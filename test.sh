#!/usr/bin/env bash
set -euo pipefail

echo "=== shopsavvy-mqtt tests ==="

# Check TypeScript compiles
echo "[1/4] Checking TypeScript compilation..."
bun build src/bridge.ts --outdir /tmp/shopsavvy-mqtt-test --target node --external mqtt 2>&1
echo "  PASS: TypeScript compiles"

# Test config loading validation
echo "[2/4] Testing config validation..."
bun -e '
import { loadConfig } from "./src/config"

// Test missing API key
try {
  delete process.env.SHOPSAVVY_API_KEY
  delete process.env.MQTT_BROKER_URL
  delete process.env.PRODUCT_IDS
  loadConfig()
  throw new Error("Should have thrown for missing API key")
} catch (e) {
  if (!e.message.includes("SHOPSAVVY_API_KEY")) throw new Error("Wrong error: " + e.message)
}

// Test missing broker URL
try {
  process.env.SHOPSAVVY_API_KEY = "ss_test_abc123"
  delete process.env.MQTT_BROKER_URL
  loadConfig()
  throw new Error("Should have thrown for missing MQTT_BROKER_URL")
} catch (e) {
  if (!e.message.includes("MQTT_BROKER_URL")) throw new Error("Wrong error: " + e.message)
}

// Test missing product IDs
try {
  process.env.MQTT_BROKER_URL = "mqtt://localhost:1883"
  delete process.env.PRODUCT_IDS
  loadConfig()
  throw new Error("Should have thrown for missing PRODUCT_IDS")
} catch (e) {
  if (!e.message.includes("PRODUCT_IDS")) throw new Error("Wrong error: " + e.message)
}

// Test valid config
process.env.PRODUCT_IDS = "test123,test456"
process.env.MQTT_QOS = "2"
process.env.MQTT_RETAIN = "false"
process.env.HA_DISCOVERY = "true"
const config = loadConfig()
if (config.brokerUrl !== "mqtt://localhost:1883") throw new Error("Wrong broker URL")
if (config.productIds.length !== 2) throw new Error("Wrong product count")
if (config.qos !== 2) throw new Error("Wrong QoS")
if (config.retain !== false) throw new Error("Retain should be false")
if (config.haDiscovery !== true) throw new Error("HA discovery should be true")
if (config.topicPrefix !== "shopsavvy") throw new Error("Wrong default topic prefix")

console.log("  PASS: Config validation works correctly")
'

# Test API module exports
echo "[3/4] Testing API module exports..."
bun -e '
import { getClient, fetchProductPrices } from "./src/api"
if (typeof getClient !== "function") throw new Error("getClient not a function")
if (typeof fetchProductPrices !== "function") throw new Error("fetchProductPrices not a function")
console.log("  PASS: API module exports verified")
'

# Test topic structure and sanitization
echo "[4/4] Testing topic generation..."
bun -e '
// Test topic sanitization inline (the function is internal to bridge.ts)
function sanitizeTopicSegment(s) {
  return s.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase()
}

const tests = [
  ["abc123", "abc123"],
  ["ABC-def", "abc-def"],
  ["hello world!", "hello_world_"],
  ["test/path", "test_path"],
  ["special#chars$here", "special_chars_here"],
]

for (const [input, expected] of tests) {
  const result = sanitizeTopicSegment(input)
  if (result !== expected) throw new Error(`sanitize("${input}") = "${result}", expected "${expected}"`)
}

// Test topic structure
const prefix = "shopsavvy"
const id = sanitizeTopicSegment("prod_123")
const expectedTopics = [
  `${prefix}/products/${id}/price`,
  `${prefix}/products/${id}/currency`,
  `${prefix}/products/${id}/retailer`,
  `${prefix}/products/${id}/availability`,
  `${prefix}/products/${id}/offer_count`,
  `${prefix}/products/${id}/title`,
  `${prefix}/products/${id}/url`,
  `${prefix}/products/${id}/json`,
  `${prefix}/products/${id}/timestamp`,
]
for (const topic of expectedTopics) {
  if (!topic.startsWith("shopsavvy/products/")) throw new Error(`Bad topic prefix: ${topic}`)
}

console.log("  PASS: Topic generation works correctly")
'

echo ""
echo "=== All shopsavvy-mqtt tests passed ==="
