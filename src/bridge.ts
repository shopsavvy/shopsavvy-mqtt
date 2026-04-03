import mqtt from "mqtt"
import { loadConfig, type MqttBridgeConfig } from "./config"
import { fetchProductPrices, type ProductPriceData } from "./api"

function sanitizeTopicSegment(s: string): string {
  return s.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase()
}

function buildTopics({ config, product }: {
  config: MqttBridgeConfig
  product: ProductPriceData
}): Record<string, string> {
  const id = sanitizeTopicSegment(product.productId)
  const prefix = config.topicPrefix

  return {
    [`${prefix}/products/${id}/price`]: product.lowestPrice !== null ? product.lowestPrice.toFixed(2) : "unavailable",
    [`${prefix}/products/${id}/currency`]: product.currency,
    [`${prefix}/products/${id}/retailer`]: product.retailer ?? "unknown",
    [`${prefix}/products/${id}/availability`]: product.availability ?? "unknown",
    [`${prefix}/products/${id}/offer_count`]: product.offerCount.toString(),
    [`${prefix}/products/${id}/title`]: product.title,
    [`${prefix}/products/${id}/url`]: product.url ?? "",
    [`${prefix}/products/${id}/json`]: JSON.stringify(product),
    [`${prefix}/products/${id}/timestamp`]: product.timestamp,
  }
}

function buildHaDiscoveryConfig({ config, product }: {
  config: MqttBridgeConfig
  product: ProductPriceData
}): Record<string, object> {
  const id = sanitizeTopicSegment(product.productId)
  const prefix = config.topicPrefix
  const haPrefix = config.haDiscoveryPrefix
  const deviceId = `shopsavvy_${id}`

  const device = {
    identifiers: [deviceId],
    name: `ShopSavvy: ${product.title}`,
    manufacturer: "ShopSavvy",
    model: "Price Monitor",
  }

  return {
    [`${haPrefix}/sensor/${deviceId}/price/config`]: {
      name: `${product.title} Price`,
      unique_id: `${deviceId}_price`,
      state_topic: `${prefix}/products/${id}/price`,
      unit_of_measurement: product.currency,
      device,
      icon: "mdi:currency-usd",
    },
    [`${haPrefix}/sensor/${deviceId}/retailer/config`]: {
      name: `${product.title} Retailer`,
      unique_id: `${deviceId}_retailer`,
      state_topic: `${prefix}/products/${id}/retailer`,
      device,
      icon: "mdi:store",
    },
    [`${haPrefix}/sensor/${deviceId}/availability/config`]: {
      name: `${product.title} Availability`,
      unique_id: `${deviceId}_availability`,
      state_topic: `${prefix}/products/${id}/availability`,
      device,
      icon: "mdi:package-variant",
    },
  }
}

async function publishProducts({ client: mqttClient, config }: {
  client: mqtt.MqttClient
  config: MqttBridgeConfig
}): Promise<void> {
  console.log(`[shopsavvy-mqtt] Polling ${config.productIds.length} products...`)

  try {
    const products = await fetchProductPrices({ apiKey: config.apiKey, productIds: config.productIds })

    for (const product of products) {
      const topics = buildTopics({ config, product })

      for (const [topic, payload] of Object.entries(topics)) {
        mqttClient.publish(topic, payload, { retain: config.retain, qos: config.qos })
      }

      console.log(`[shopsavvy-mqtt] Published ${product.title}: ${product.lowestPrice !== null ? `$${product.lowestPrice.toFixed(2)}` : "unavailable"} (${product.offerCount} offers)`)
    }

    // Publish summary
    const summaryTopic = `${config.topicPrefix}/status`
    mqttClient.publish(summaryTopic, JSON.stringify({
      products_monitored: products.length,
      last_update: new Date().toISOString(),
    }), { retain: config.retain, qos: config.qos })

  } catch (error) {
    console.error(`[shopsavvy-mqtt] Poll error:`, error instanceof Error ? error.message : error)
  }
}

async function publishHaDiscovery({ client: mqttClient, config }: {
  client: mqtt.MqttClient
  config: MqttBridgeConfig
}): Promise<void> {
  console.log(`[shopsavvy-mqtt] Publishing Home Assistant discovery configs...`)

  try {
    const products = await fetchProductPrices({ apiKey: config.apiKey, productIds: config.productIds })

    for (const product of products) {
      const configs = buildHaDiscoveryConfig({ config, product })

      for (const [topic, payload] of Object.entries(configs)) {
        mqttClient.publish(topic, JSON.stringify(payload), { retain: true, qos: 1 })
      }
    }

    console.log(`[shopsavvy-mqtt] Published HA discovery for ${products.length} products`)
  } catch (error) {
    console.error(`[shopsavvy-mqtt] HA discovery error:`, error instanceof Error ? error.message : error)
  }
}

// Main entry point
const config = loadConfig()

console.log(`[shopsavvy-mqtt] Connecting to MQTT broker: ${config.brokerUrl}`)
console.log(`[shopsavvy-mqtt] Client ID: ${config.clientId}`)
console.log(`[shopsavvy-mqtt] Topic prefix: ${config.topicPrefix}`)
console.log(`[shopsavvy-mqtt] Monitoring ${config.productIds.length} product(s)`)
console.log(`[shopsavvy-mqtt] Poll interval: ${config.pollIntervalSeconds}s`)
console.log(`[shopsavvy-mqtt] QoS: ${config.qos}, Retain: ${config.retain}`)
if (config.haDiscovery) {
  console.log(`[shopsavvy-mqtt] Home Assistant discovery enabled (prefix: ${config.haDiscoveryPrefix})`)
}

const mqttClient = mqtt.connect(config.brokerUrl, {
  clientId: config.clientId,
  username: config.username,
  password: config.password,
  clean: true,
  reconnectPeriod: 5000,
})

mqttClient.on("connect", async () => {
  console.log(`[shopsavvy-mqtt] Connected to MQTT broker`)

  // Publish HA discovery if enabled
  if (config.haDiscovery) {
    await publishHaDiscovery({ client: mqttClient, config })
  }

  // Initial publish
  await publishProducts({ client: mqttClient, config })

  // Schedule recurring publishes
  setInterval(() => publishProducts({ client: mqttClient, config }), config.pollIntervalSeconds * 1000)
})

mqttClient.on("error", (error) => {
  console.error(`[shopsavvy-mqtt] MQTT error:`, error.message)
})

mqttClient.on("reconnect", () => {
  console.log(`[shopsavvy-mqtt] Reconnecting to MQTT broker...`)
})

mqttClient.on("close", () => {
  console.log(`[shopsavvy-mqtt] MQTT connection closed`)
})
