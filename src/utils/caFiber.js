export const CA_FIBER_LAYER_URL =
  'https://services3.arcgis.com/J6eHAgu5RdVbyKiM/arcgis/rest/services/Fibre_optics_coverage/FeatureServer/0'

const CA_FIBER_QUERY_URL = `${CA_FIBER_LAYER_URL}/query?f=geojson&where=Shape__Length%20IS%20NOT%20NULL&outFields=OBJECTID,Name,operator,Length_km,STATUS,Shape__Length&returnGeometry=true&outSR=4326&returnZ=false&returnM=false&geometryPrecision=5&resultOffset=0&resultRecordCount=2000`

const fallbackNames = ['Fibre route', 'Backbone span', 'Metro segment', 'Transmission link']

function getLineStrings(geometry) {
  if (!geometry) return []
  if (geometry.type === 'LineString') return [geometry.coordinates]
  if (geometry.type === 'MultiLineString') return geometry.coordinates
  return []
}

function getRouteName(properties, index) {
  const candidates = [properties?.Name, properties?.LINE_NAME, properties?.operator]
  const value = candidates.find((candidate) => candidate && String(candidate).trim())
  return value ? String(value).trim() : `${fallbackNames[index % fallbackNames.length]} ${index + 1}`
}

function getOperator(properties) {
  return properties?.operator && String(properties.operator).trim()
    ? String(properties.operator).trim()
    : 'unknown'
}

function getLengthKm(properties) {
  if (Number.isFinite(properties?.Length_km)) return properties.Length_km
  if (Number.isFinite(properties?.Shape__Length)) return properties.Shape__Length / 1000
  return 0
}

function getNodeKey([lng, lat]) {
  return `${lng.toFixed(4)},${lat.toFixed(4)}`
}

function addNode(nodeMap, coordinate, route) {
  const key = getNodeKey(coordinate)
  const existing = nodeMap.get(key)

  if (existing) {
    existing.degree += 1
    existing.routes.add(route.name)
    existing.operators.add(route.operator)
    return existing
  }

  const node = {
    id: `node-${nodeMap.size + 1}`,
    key,
    coordinate,
    degree: 1,
    routes: new Set([route.name]),
    operators: new Set([route.operator]),
  }
  nodeMap.set(key, node)
  return node
}

export async function fetchCaFiberCoverage({ signal } = {}) {
  const response = await fetch(CA_FIBER_QUERY_URL, { signal })

  if (!response.ok) {
    throw new Error(`CA fibre layer responded with ${response.status}`)
  }

  const geojson = await response.json()

  if (geojson.error) {
    throw new Error(geojson.error.message || 'CA fibre layer returned an error')
  }

  return {
    ...geojson,
    features: (geojson.features ?? []).filter((feature) => getLineStrings(feature.geometry).length > 0),
  }
}

export function buildFiberNetwork(geojson) {
  const nodeMap = new Map()
  const links = []
  const operators = new Map()
  let totalLengthKm = 0

  ;(geojson?.features ?? []).forEach((feature, featureIndex) => {
    const properties = feature.properties ?? {}
    const operator = getOperator(properties)
    const route = {
      id: `route-${properties.OBJECTID ?? featureIndex}`,
      name: getRouteName(properties, featureIndex),
      operator,
      lengthKm: getLengthKm(properties),
      status: properties.STATUS || 'mapped',
    }
    const lineStrings = getLineStrings(feature.geometry)

    totalLengthKm += route.lengthKm
    operators.set(operator, (operators.get(operator) ?? 0) + 1)

    lineStrings.forEach((coordinates, partIndex) => {
      if (coordinates.length < 2) return

      const from = addNode(nodeMap, coordinates[0], route)
      const to = addNode(nodeMap, coordinates[coordinates.length - 1], route)

      links.push({
        ...route,
        id: `${route.id}-${partIndex}`,
        from: from.id,
        to: to.id,
        partIndex,
      })
    })
  })

  const nodes = [...nodeMap.values()]
    .map((node) => ({
      ...node,
      routes: [...node.routes].slice(0, 4),
      operators: [...node.operators].slice(0, 4),
      type: node.degree > 4 ? 'hub' : node.degree > 2 ? 'junction' : 'terminal',
    }))
    .sort((a, b) => b.degree - a.degree)

  return {
    nodes,
    links,
    operators: [...operators.entries()].sort((a, b) => b[1] - a[1]),
    totalLengthKm,
  }
}
