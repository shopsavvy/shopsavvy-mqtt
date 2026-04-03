export interface MqttBridgeConfig {
  /** ShopSavvy API key */
  apiKey: string
  /** MQTT broker URL (e.g., mqtt://localhost:1883) */
  brokerUrl: string
  /** MQTT username */
  username?: string
  /** MQTT password */
  password?: string
  /** MQTT client ID */
  clientId: string
  /** Topic prefix (e.g., shopsavvy) */
  topicPrefix: string
  /** Product identifiers to monitor */
  productIds: string[]
  /** Poll interval in seconds */
  pollIntervalSeconds: number
  /** Retain MQTT messages */
  retain: boolean
  /** MQTT QoS level (0, 1, or 2) */
  qos: 0 | 1 | 2
  /** Home Assistant MQTT discovery enabled */
  haDiscovery: boolean
  /** Home Assistant discovery prefix */
  haDiscoveryPrefix: string
}

export function loadConfig(): MqttBridgeConfig {
  const apiKey = process.env.SHOPSAVVY_API_KEY
  if (!apiKey) {
    throw new Error("SHOPSAVVY_API_KEY environment variable is required. Get one at https://shopsavvy.com/data")
  }

  const brokerUrl = process.env.MQTT_BROKER_URL
  if (!brokerUrl) {
    throw new Error("MQTT_BROKER_URL environment variable is required (e.g., mqtt://localhost:1883)")
  }

  const productIds = (process.env.PRODUCT_IDS ?? "").split(",").map(s => s.trim()).filter(Boolean)
  if (productIds.length === 0) {
    throw new Error("PRODUCT_IDS environment variable is required (comma-separated product identifiers)")
  }

  const qosRaw = parseInt(process.env.MQTT_QOS ?? "1", 10)
  if (qosRaw !== 0 && qosRaw !== 1 && qosRaw !== 2) {
    throw new Error("MQTT_QOS must be 0, 1, or 2")
  }

  return {
    apiKey,
    brokerUrl,
    username: process.env.MQTT_USERNAME,
    password: process.env.MQTT_PASSWORD,
    clientId: process.env.MQTT_CLIENT_ID ?? `shopsavvy-mqtt-${Date.now()}`,
    topicPrefix: process.env.MQTT_TOPIC_PREFIX ?? "shopsavvy",
    productIds,
    pollIntervalSeconds: parseInt(process.env.POLL_INTERVAL_SECONDS ?? "300", 10),
    retain: (process.env.MQTT_RETAIN ?? "true") === "true",
    qos: qosRaw as 0 | 1 | 2,
    haDiscovery: (process.env.HA_DISCOVERY ?? "false") === "true",
    haDiscoveryPrefix: process.env.HA_DISCOVERY_PREFIX ?? "homeassistant",
  }
}
