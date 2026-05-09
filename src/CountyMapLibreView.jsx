function applyCyberMapTheme(map) {
  const theme = {
    background: '#e6eeee',
    water: '#bfdadf',
    land: '#e9f1ec',
    park: '#ccdfcb',
    roads: '#a9875d',
    minorRoads: '#a8b8be',
    buildings: '#c4d2cc',
    buildingExtrusions: '#aebfb8',
    buildingLines: '#8fa39d',
    labels: '#46545b',
    county: '#2e8e83',
  }

  map.getStyle().layers.forEach((layer) => {
    const id = layer.id.toLowerCase()

    if (layer.type === 'background') {
      map.setPaintProperty(layer.id, 'background-color', theme.background)
    }

    if (layer.type === 'fill') {
      if (id.includes('water')) {
        map.setPaintProperty(layer.id, 'fill-color', theme.water)
      } else if (id.includes('park') || id.includes('green') || id.includes('wood')) {
        map.setPaintProperty(layer.id, 'fill-color', theme.park)
        map.setPaintProperty(layer.id, 'fill-opacity', 0.55)
      } else if (id.includes('building')) {
        map.setPaintProperty(layer.id, 'fill-color', theme.buildings)
        map.setPaintProperty(layer.id, 'fill-opacity', 0.68)
      } else if (id.includes('land') || id.includes('earth')) {
        map.setPaintProperty(layer.id, 'fill-color', theme.land)
      }
    }

    if (layer.type === 'fill-extrusion') {
      if (id.includes('building')) {
        map.setPaintProperty(layer.id, 'fill-extrusion-color', theme.buildingExtrusions)
        map.setPaintProperty(layer.id, 'fill-extrusion-opacity', 0.58)
      }
    }

    if (layer.type === 'line') {
      if (id.includes('road') || id.includes('street') || id.includes('highway')) {
        map.setPaintProperty(layer.id, 'line-color', theme.roads)
        map.setPaintProperty(layer.id, 'line-opacity', 0.46)
      }

      if (id.includes('minor') || id.includes('path') || id.includes('track')) {
        map.setPaintProperty(layer.id, 'line-color', theme.minorRoads)
        map.setPaintProperty(layer.id, 'line-opacity', 0.28)
      }

      if (id.includes('building')) {
        map.setPaintProperty(layer.id, 'line-color', theme.buildingLines)
        map.setPaintProperty(layer.id, 'line-opacity', 0.24)
      }

      if (id.includes('boundary')) {
        map.setPaintProperty(layer.id, 'line-color', '#96a9af')
        map.setPaintProperty(layer.id, 'line-opacity', 0.5)
      }
    }

    if (layer.type === 'symbol') {
      if (layer.layout?.['text-field']) {
        map.setPaintProperty(layer.id, 'text-color', theme.labels)
        map.setPaintProperty(layer.id, 'text-halo-color', '#f4f8f7')
        map.setPaintProperty(layer.id, 'text-halo-width', 1.5)
      }
    }
  })
}
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { buildFiberNetwork, fetchCaFiberCoverage } from './utils/caFiber'

const DEFAULT_LAYER_VISIBILITY = {
  existingRoutes: true,
  nodes: true,
  packets: true,
  suggestedRoutes: true,
}

const FIBER_LAYER_GROUPS = {
  existingRoutes: ['ca-fiber-routes-glow', 'ca-fiber-routes-main'],
  nodes: ['ca-fiber-nodes-main'],
  packets: ['ca-fiber-packets'],
  suggestedRoutes: [
    'suggested-fiber-routes-glow',
    'suggested-fiber-routes-main',
    'suggested-fiber-routes-points',
  ],
}

const FIBER_LAYER_CONTROLS = [
  {
    key: 'existingRoutes',
    label: 'Existing CA routes',
    description: 'Published fibre spans',
  },
  {
    key: 'nodes',
    label: 'Fibre nodes',
    description: 'Hubs, junctions, terminals',
  },
  {
    key: 'packets',
    label: 'Live transfer',
    description: 'Simulated packet motion',
  },
  {
    key: 'suggestedRoutes',
    label: 'Suggested routes',
    description: 'Dummy planning layer',
  },
]

const SUGGESTED_ROUTE_LIMIT = 3
const MAX_CONTEXT_ROAD_FEATURES = 260
const MAX_BUILDING_SAMPLED_CANDIDATES = 18
const CAMERA_MODES = [
  ['bird', 'Bird view', 'Flat map'],
  ['side', '3D side', 'Pitched buildings'],
]
const SEARCH_IDLE_COPY = 'Search Kenya addresses, streets, buildings, and landmarks.'
const SEARCH_MIN_LENGTH = 3
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search'

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => {
    const entities = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return entities[char]
  })
}

function getSearchResultName(result) {
  return (
    result.namedetails?.name ||
    result.name ||
    result.address?.building ||
    result.address?.road ||
    result.display_name?.split(',')[0] ||
    'Mapped place'
  )
}

function formatSearchType(result) {
  return [result.class, result.type].filter(Boolean).join(' / ') || 'Map location'
}

function getSearchBoundingBox(result) {
  if (!Array.isArray(result.boundingbox) || result.boundingbox.length !== 4) return null
  const [south, north, west, east] = result.boundingbox.map(Number)
  if ([south, north, west, east].some((value) => Number.isNaN(value))) return null
  if (Math.abs(north - south) < 0.0001 && Math.abs(east - west) < 0.0001) return null
  return [
    [west, south],
    [east, north],
  ]
}

function normalizeSearchResult(result) {
  const lon = Number(result.lon)
  const lat = Number(result.lat)

  if (Number.isNaN(lon) || Number.isNaN(lat)) return null

  const name = getSearchResultName(result)
  const label = result.display_name || name

  return {
    id: String(result.place_id ?? `${result.osm_type}-${result.osm_id}-${lon}-${lat}`),
    name,
    label,
    type: formatSearchType(result),
    coordinate: [lon, lat],
    boundingBox: getSearchBoundingBox(result),
  }
}

function createSearchMarkerElement() {
  const marker = document.createElement('div')
  const pulse = document.createElement('span')
  marker.className = 'map-search-marker'
  marker.appendChild(pulse)
  return marker
}

function getLineStrings(geometry) {
  if (!geometry) return []
  if (geometry.type === 'LineString') return [geometry.coordinates]
  if (geometry.type === 'MultiLineString') return geometry.coordinates
  return []
}

function nodesToGeoJson(nodes) {
  return {
    type: 'FeatureCollection',
    features: nodes.map((node) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: node.coordinate,
      },
      properties: {
        id: node.id,
        degree: node.degree,
        type: node.type,
        operators: node.operators.join(', '),
        routes: node.routes.join(', '),
      },
    })),
  }
}

function buildPacketRoutes(geojson) {
  const routes = []

  ;(geojson?.features ?? []).forEach((feature, featureIndex) => {
    getLineStrings(feature.geometry).forEach((coordinates, partIndex) => {
      if (coordinates.length < 2 || routes.length >= 80) return
      routes.push({
        id: `packet-${feature.properties?.OBJECTID ?? featureIndex}-${partIndex}`,
        coordinates,
        offset: ((featureIndex + partIndex) % 17) / 17,
        duration: 6500 + ((featureIndex + partIndex) % 7) * 900,
      })
    })
  })

  return routes
}

function interpolateAlongLine(coordinates, progress) {
  const maxIndex = coordinates.length - 1
  const scaled = progress * maxIndex
  const index = Math.min(Math.floor(scaled), maxIndex - 1)
  const local = scaled - index
  const from = coordinates[index]
  const to = coordinates[index + 1]

  return [
    from[0] + (to[0] - from[0]) * local,
    from[1] + (to[1] - from[1]) * local,
  ]
}

function packetGeoJson(packetRoutes, now) {
  return {
    type: 'FeatureCollection',
    features: packetRoutes.map((route) => {
      const progress = ((now % route.duration) / route.duration + route.offset) % 1
      return {
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: interpolateAlongLine(route.coordinates, progress),
        },
        properties: {
          id: route.id,
        },
      }
    }),
  }
}

function addCaFiberLayers(map, fiberGeoJson, network) {
  map.addSource('ca-fiber-routes', {
    type: 'geojson',
    data: fiberGeoJson,
  })

  map.addSource('ca-fiber-nodes', {
    type: 'geojson',
    data: nodesToGeoJson(network.nodes),
  })

  map.addSource('ca-fiber-packets', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: [],
    },
  })

  map.addLayer({
    id: 'ca-fiber-routes-glow',
    type: 'line',
    source: 'ca-fiber-routes',
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
    },
    paint: {
      'line-color': '#2d6f99',
      'line-width': 5,
      'line-opacity': 0.1,
      'line-blur': 3.5,
    },
  })

  map.addLayer({
    id: 'ca-fiber-routes-main',
    type: 'line',
    source: 'ca-fiber-routes',
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
    },
    paint: {
      'line-color': '#2d6f99',
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 11, 2.8, 15, 5],
      'line-opacity': 0.72,
    },
  })

  map.addLayer({
    id: 'ca-fiber-packets',
    type: 'circle',
    source: 'ca-fiber-packets',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 2, 13, 4.5],
      'circle-color': '#b56b5e',
      'circle-opacity': 0.8,
      'circle-blur': 0.12,
      'circle-stroke-color': '#8f5149',
      'circle-stroke-width': 0.7,
    },
  })

  map.addLayer({
    id: 'ca-fiber-nodes-main',
    type: 'circle',
    source: 'ca-fiber-nodes',
    paint: {
      'circle-radius': [
        'match',
        ['get', 'type'],
        'hub',
        5,
        'junction',
        4,
        3,
      ],
      'circle-color': [
        'match',
        ['get', 'type'],
        'hub',
        '#2e8a5f',
        'junction',
        '#a96e2d',
        '#506675',
      ],
      'circle-stroke-color': [
        'match',
        ['get', 'type'],
        'hub',
        '#216b4d',
        'junction',
        '#75522f',
        '#3d5260',
      ],
      'circle-stroke-width': [
        'match',
        ['get', 'type'],
        'hub',
        1.2,
        'junction',
        1,
        0.85,
      ],
      'circle-opacity': 0.88,
    },
  })
}

function getFeatureBounds(feature) {
  const bounds = new maplibregl.LngLatBounds()

  const addCoord = (coord) => {
    bounds.extend(coord)
  }

  const walk = (coords) => {
    if (typeof coords[0] === 'number') {
      addCoord(coords)
    } else {
      coords.forEach(walk)
    }
  }

  walk(feature.geometry.coordinates)
  return bounds
}

function getPointInBounds(bounds, x, y) {
  const west = bounds.getWest()
  const east = bounds.getEast()
  const south = bounds.getSouth()
  const north = bounds.getNorth()

  return [
    west + (east - west) * x,
    south + (north - south) * y,
  ]
}

function buildSuggestedRoutes(feature) {
  const bounds = getFeatureBounds(feature)
  const point = (x, y) => getPointInBounds(bounds, x, y)

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [point(0.12, 0.46), point(0.34, 0.54), point(0.58, 0.51), point(0.88, 0.63)],
        },
        properties: {
          name: 'Suggested backbone infill',
          priority: 'High',
          status: 'Planning simulation',
          rationale: 'Fallback corridor based on county shape until road and building context is available.',
        },
      },
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [point(0.18, 0.22), point(0.32, 0.34), point(0.52, 0.38), point(0.74, 0.32), point(0.86, 0.2)],
        },
        properties: {
          name: 'Suggested redundancy loop',
          priority: 'Medium',
          status: 'Planning simulation',
          rationale: 'Fallback loop for redundancy planning until MapLibre context finishes loading.',
        },
      },
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [point(0.42, 0.78), point(0.5, 0.66), point(0.62, 0.58), point(0.72, 0.48)],
        },
        properties: {
          name: 'Suggested last-mile spur',
          priority: 'Medium',
          status: 'Planning simulation',
          rationale: 'Fallback spur for underserved edges until visible roads and buildings are sampled.',
        },
      },
    ],
  }
}

function getStyleLayerIds(map, { types, keywords }) {
  let style
  try {
    style = map.getStyle?.()
  } catch {
    return []
  }

  return (style?.layers ?? [])
    .filter((layer) => types.includes(layer.type))
    .filter((layer) => {
      const id = layer.id.toLowerCase()
      const sourceLayer = String(layer['source-layer'] ?? '').toLowerCase()
      return keywords.some((keyword) => id.includes(keyword) || sourceLayer.includes(keyword))
    })
    .map((layer) => layer.id)
}

function getExistingLayerIds(map, layerIds) {
  return layerIds.filter((layerId) => {
    try {
      return Boolean(map.getLayer(layerId))
    } catch {
      return false
    }
  })
}

function queryRenderedFeaturesSafely(map, geometry, layerIds) {
  const existingLayerIds = getExistingLayerIds(map, layerIds)
  if (!existingLayerIds.length) return []

  try {
    return map.queryRenderedFeatures(geometry, { layers: existingLayerIds })
  } catch (error) {
    console.warn('MapLibre query skipped:', error)
    return []
  }
}

function getQueryBox(map) {
  const canvas = map.getCanvas()
  return [
    [0, 0],
    [canvas.clientWidth, canvas.clientHeight],
  ]
}

function screenLength(map, coordinates) {
  return coordinates.reduce((length, coordinate, index) => {
    if (index === 0) return length
    const from = map.project(coordinates[index - 1])
    const to = map.project(coordinate)
    return length + Math.hypot(to.x - from.x, to.y - from.y)
  }, 0)
}

function getCoordinateAtRatio(coordinates, ratio) {
  if (coordinates.length < 2) return coordinates[0]
  const maxIndex = coordinates.length - 1
  const scaled = ratio * maxIndex
  const index = Math.min(Math.floor(scaled), maxIndex - 1)
  const local = scaled - index
  const from = coordinates[index]
  const to = coordinates[index + 1]

  return [
    from[0] + (to[0] - from[0]) * local,
    from[1] + (to[1] - from[1]) * local,
  ]
}

function estimateBuildingPressure(map, coordinates, buildingLayerIds) {
  if (!buildingLayerIds.length) return 0

  return [0.15, 0.35, 0.55, 0.75, 0.9].reduce((pressure, ratio) => {
    const point = map.project(getCoordinateAtRatio(coordinates, ratio))
    const features = queryRenderedFeaturesSafely(
      map,
      [
        [point.x - 12, point.y - 12],
        [point.x + 12, point.y + 12],
      ],
      buildingLayerIds,
    )
    return pressure + Math.min(features.length, 10)
  }, 0)
}

function isInsideBounds(bounds, coordinate) {
  const [lng, lat] = coordinate
  return lng >= bounds.getWest() && lng <= bounds.getEast() && lat >= bounds.getSouth() && lat <= bounds.getNorth()
}

function routeKey(coordinates) {
  const start = coordinates[0]
  const end = coordinates[coordinates.length - 1]
  return `${start[0].toFixed(3)},${start[1].toFixed(3)}-${end[0].toFixed(3)},${end[1].toFixed(3)}`
}

function hasSimilarMidpoint(map, route, selectedRoutes) {
  const midpoint = map.project(getCoordinateAtRatio(route.coordinates, 0.5))
  return selectedRoutes.some((selected) => {
    const selectedMidpoint = map.project(getCoordinateAtRatio(selected.coordinates, 0.5))
    return Math.hypot(midpoint.x - selectedMidpoint.x, midpoint.y - selectedMidpoint.y) < 76
  })
}

function buildContextAwareSuggestedRoutes(map, countyFeature) {
  const roadLayerIds = getStyleLayerIds(map, {
    types: ['line'],
    keywords: ['road', 'street', 'highway', 'transportation', 'motorway', 'trunk', 'primary'],
  })
  const buildingLayerIds = getStyleLayerIds(map, {
    types: ['fill', 'fill-extrusion'],
    keywords: ['building'],
  })

  if (!roadLayerIds.length) {
    return buildSuggestedRoutes(countyFeature)
  }

  const countyBounds = getFeatureBounds(countyFeature)
  const seen = new Set()
  const roughCandidates = queryRenderedFeaturesSafely(map, getQueryBox(map), roadLayerIds)
    .slice(0, MAX_CONTEXT_ROAD_FEATURES)
    .flatMap((feature) =>
      getLineStrings(feature.geometry).map((coordinates) => ({
        coordinates: coordinates.filter((coordinate) => isInsideBounds(countyBounds, coordinate)),
        layerId: feature.layer?.id ?? 'road corridor',
      })),
    )
    .filter((candidate) => candidate.coordinates.length >= 2)
    .map((candidate) => {
      const length = screenLength(map, candidate.coordinates)
      const majorCorridor = /motorway|trunk|primary|secondary|highway/i.test(candidate.layerId)
      return {
        ...candidate,
        length,
        majorCorridor,
        preliminaryScore: length + (majorCorridor ? 90 : 0),
      }
    })
    .filter((candidate) => candidate.length > 90)
    .filter((candidate) => {
      const key = routeKey(candidate.coordinates)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => b.preliminaryScore - a.preliminaryScore)
    .slice(0, MAX_BUILDING_SAMPLED_CANDIDATES)

  const candidates = roughCandidates
    .map((candidate) => {
      const buildingPressure = estimateBuildingPressure(map, candidate.coordinates, buildingLayerIds)
      return {
        ...candidate,
        buildingPressure,
        score: candidate.preliminaryScore - buildingPressure * 18,
      }
    })
    .sort((a, b) => b.score - a.score)

  const selectedRoutes = []
  for (const candidate of candidates) {
    if (hasSimilarMidpoint(map, candidate, selectedRoutes)) continue
    selectedRoutes.push(candidate)
    if (selectedRoutes.length >= SUGGESTED_ROUTE_LIMIT) break
  }

  if (selectedRoutes.length < 2) {
    return buildSuggestedRoutes(countyFeature)
  }

  const names = ['Road-aligned backbone candidate', 'Low-disruption redundancy candidate', 'Context-aware last-mile candidate']

  return {
    type: 'FeatureCollection',
    features: selectedRoutes.map((route, index) => ({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: route.coordinates,
      },
      properties: {
        name: names[index] ?? `Suggested route candidate ${index + 1}`,
        priority: index === 0 ? 'High' : 'Medium',
        status: 'Context simulation',
        rationale:
          route.buildingPressure > 18
            ? 'Follows a visible road corridor while limiting crossings through the densest building footprints available in the current map view.'
            : 'Follows an existing road or transport corridor and avoids nearby building footprints where the visible basemap allows.',
        context: `${Math.round(route.length)} px corridor / building pressure ${route.buildingPressure}`,
      },
    })),
  }
}

function suggestedRoutePointsToGeoJson(suggestedGeoJson) {
  return {
    type: 'FeatureCollection',
    features: suggestedGeoJson.features.flatMap((feature) => {
      const coordinates = feature.geometry.coordinates
      const endpoints = [
        ['origin', coordinates[0]],
        ['target', coordinates[coordinates.length - 1]],
      ]

      return endpoints.map(([role, coordinate]) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: coordinate,
        },
        properties: {
          role,
          route: feature.properties.name,
          priority: feature.properties.priority,
        },
      }))
    }),
  }
}

function setSuggestedRouteData(map, suggestedGeoJson) {
  const routeSource = map.getSource('suggested-fiber-routes')
  const pointSource = map.getSource('suggested-fiber-route-points')

  try {
    if (routeSource) {
      routeSource.setData(suggestedGeoJson)
    }

    if (pointSource) {
      pointSource.setData(suggestedRoutePointsToGeoJson(suggestedGeoJson))
    }
  } catch (error) {
    console.warn('Suggested route update skipped:', error)
  }
}

function addSuggestedRouteLayers(map, suggestedGeoJson) {
  map.addSource('suggested-fiber-routes', {
    type: 'geojson',
    data: suggestedGeoJson,
  })

  map.addSource('suggested-fiber-route-points', {
    type: 'geojson',
    data: suggestedRoutePointsToGeoJson(suggestedGeoJson),
  })

  map.addLayer({
    id: 'suggested-fiber-routes-glow',
    type: 'line',
    source: 'suggested-fiber-routes',
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
    },
    paint: {
      'line-color': '#b56b5e',
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 5, 11, 8, 15, 11],
      'line-opacity': 0.16,
      'line-blur': 4,
    },
  })

  map.addLayer({
    id: 'suggested-fiber-routes-main',
    type: 'line',
    source: 'suggested-fiber-routes',
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
    },
    paint: {
      'line-color': [
        'match',
        ['get', 'priority'],
        'High',
        '#b56b5e',
        'Medium',
        '#2e8e83',
        '#506675',
      ],
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.6, 11, 3.2, 15, 5],
      'line-opacity': 0.92,
      'line-dasharray': [2.1, 1.25],
    },
  })

  map.addLayer({
    id: 'suggested-fiber-routes-points',
    type: 'circle',
    source: 'suggested-fiber-route-points',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 3.5, 13, 6],
      'circle-color': [
        'match',
        ['get', 'role'],
        'origin',
        '#2e8e83',
        '#b56b5e',
      ],
      'circle-stroke-color': '#fbfaf6',
      'circle-stroke-width': 1.1,
      'circle-opacity': 0.94,
    },
  })
}

function setLayerGroupVisibility(map, layerIds, visible) {
  layerIds.forEach((layerId) => {
    try {
      if (!map.getLayer(layerId)) return
      map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none')
    } catch (error) {
      console.warn(`Layer visibility skipped for ${layerId}:`, error)
    }
  })
}

function applyFiberLayerVisibility(map, visibility) {
  Object.entries(FIBER_LAYER_GROUPS).forEach(([key, layerIds]) => {
    setLayerGroupVisibility(map, layerIds, visibility[key])
  })
}

function moveLayersToFront(map, layerIds) {
  layerIds.forEach((layerId) => {
    try {
      if (map.getLayer(layerId)) {
        map.moveLayer(layerId)
      }
    } catch (error) {
      console.warn(`Layer move skipped for ${layerId}:`, error)
    }
  })
}

export default function CountyMapLibreView({ countyGeoJson, onClose, controlsPortalTarget }) {
  const mapContainer = useRef(null)
  const mapRef = useRef(null)
  const visibilityReplayFrame = useRef(0)
  const searchAbortRef = useRef(null)
  const searchMarkerRef = useRef(null)
  const skipNextSearchRef = useRef(false)
  const [layerVisibility, setLayerVisibility] = useState(DEFAULT_LAYER_VISIBILITY)
  const layerVisibilityRef = useRef(DEFAULT_LAYER_VISIBILITY)
  const [cameraMode, setCameraMode] = useState('bird')
  const cameraModeRef = useRef('bird')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchStatus, setSearchStatus] = useState(SEARCH_IDLE_COPY)
  const [isSearchLoading, setIsSearchLoading] = useState(false)
  const [networkStats, setNetworkStats] = useState({
    routes: 0,
    nodes: 0,
    lengthKm: 0,
    status: 'Loading CA fibre network',
  })

  const countyFeatureCollection = useMemo(() => {
    if (!countyGeoJson) return null

    return {
      type: 'FeatureCollection',
      features: [countyGeoJson],
    }
  }, [countyGeoJson])

  const runPlaceSearch = useCallback(
    (query) => {
      const trimmed = query.trim()

      if (searchAbortRef.current) {
        searchAbortRef.current.abort()
      }

      if (trimmed.length < SEARCH_MIN_LENGTH) {
        setIsSearchLoading(false)
        setSearchResults([])
        setSearchStatus(trimmed ? 'Keep typing to search the map.' : SEARCH_IDLE_COPY)
        return
      }

      const controller = new AbortController()
      searchAbortRef.current = controller

      const params = new URLSearchParams({
        q: trimmed,
        format: 'jsonv2',
        addressdetails: '1',
        extratags: '1',
        namedetails: '1',
        countrycodes: 'ke',
        limit: '6',
        'accept-language': 'en',
      })

      try {
        const countyBounds = countyGeoJson ? getFeatureBounds(countyGeoJson) : null
        if (countyBounds) {
          params.set(
            'viewbox',
            `${countyBounds.getWest()},${countyBounds.getNorth()},${countyBounds.getEast()},${countyBounds.getSouth()}`,
          )
        }
      } catch (error) {
        console.warn('Search bounds could not be prepared:', error)
      }

      setIsSearchLoading(true)
      setSearchStatus('Searching Kenya map data...')

      fetch(`${NOMINATIM_SEARCH_URL}?${params.toString()}`, {
        signal: controller.signal,
      })
        .then((response) => {
          if (!response.ok) {
            throw new Error(`Search failed with status ${response.status}`)
          }
          return response.json()
        })
        .then((results) => {
          const places = results.map(normalizeSearchResult).filter(Boolean)
          setSearchResults(places)
          setSearchStatus(places.length ? `${places.length} match${places.length === 1 ? '' : 'es'} found.` : 'No Kenya matches found.')
        })
        .catch((error) => {
          if (error.name === 'AbortError') return
          setSearchResults([])
          setSearchStatus('Search is unavailable right now.')
          console.error('Map search failed:', error)
        })
        .finally(() => {
          if (searchAbortRef.current === controller) {
            searchAbortRef.current = null
            setIsSearchLoading(false)
          }
        })
    },
    [countyGeoJson],
  )

  useEffect(() => {
    layerVisibilityRef.current = layerVisibility
  }, [layerVisibility])

  useEffect(() => {
    cameraModeRef.current = cameraMode
  }, [cameraMode])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    applyFiberLayerVisibility(map, layerVisibility)
  }, [layerVisibility])

  useEffect(() => {
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false
      return undefined
    }

    const timeout = setTimeout(() => {
      runPlaceSearch(searchQuery)
    }, 420)

    return () => clearTimeout(timeout)
  }, [runPlaceSearch, searchQuery])

  useEffect(() => {
    if (!countyGeoJson || !mapContainer.current || mapRef.current) return
    const controller = new AbortController()
    let packetAnimation = 0
    let active = true

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [37.9062, -0.0236],
      zoom: 6,
      attributionControl: false,
    })

    mapRef.current = map

    const replayLayerVisibility = () => {
      if (!active) return
      applyFiberLayerVisibility(map, layerVisibilityRef.current)
    }

    const syncCameraMode = () => {
      if (!active) return
      const nextMode = map.getPitch() > 24 ? 'side' : 'bird'
      if (cameraModeRef.current !== nextMode) {
        cameraModeRef.current = nextMode
        setCameraMode(nextMode)
      }
    }

    map.on('idle', replayLayerVisibility)
    map.on('moveend', syncCameraMode)

    map.on('load', () => {
      applyCyberMapTheme(map)

      map.addSource('selected-county', {
        type: 'geojson',
        data: countyFeatureCollection,
      })

      map.addLayer({
        id: 'selected-county-fill',
        type: 'fill',
        source: 'selected-county',
        paint: {
          'fill-color': '#2e8e83',
          'fill-opacity': 0.13,
        },
      })

      map.addLayer({
        id: 'selected-county-outline',
        type: 'line',
        source: 'selected-county',
        paint: {
          'line-color': '#2d6f99',
          'line-width': 2.5,
          'line-opacity': 0.78,
        },
      })

      const bounds = getFeatureBounds(countyGeoJson)
      const suggestedRoutes = buildSuggestedRoutes(countyGeoJson)

      addSuggestedRouteLayers(map, suggestedRoutes)
      applyFiberLayerVisibility(map, layerVisibilityRef.current)

      map.fitBounds(bounds, {
        padding: 70,
        duration: 900,
      })

      map.once('idle', () => {
        if (!active) return
        try {
          const contextRoutes = buildContextAwareSuggestedRoutes(map, countyGeoJson)
          setSuggestedRouteData(map, contextRoutes)
          moveLayersToFront(map, FIBER_LAYER_GROUPS.suggestedRoutes)
          if (map.getLayer('selected-county-outline')) {
            map.moveLayer('selected-county-outline')
          }
        } catch (error) {
          console.warn('Context-aware route simulation skipped:', error)
        }
        applyFiberLayerVisibility(map, layerVisibilityRef.current)
      })

      map.on('click', 'suggested-fiber-routes-main', (event) => {
        const feature = event.features[0]
        const props = feature.properties

        new maplibregl.Popup({
          closeButton: true,
          closeOnClick: true,
        })
          .setLngLat(event.lngLat)
          .setHTML(`
            <div style="font-family: DM Mono, monospace; color: #23313a;">
              <strong>${props.name || 'Suggested fibre route'}</strong><br />
              Status: ${props.status || 'Planning simulation'}<br />
              Priority: ${props.priority || 'Candidate'}<br />
              ${props.rationale || 'Dummy path for future routing analysis.'}<br />
              ${props.context ? `Context: ${props.context}` : ''}
            </div>
          `)
          .addTo(map)
      })

      map.on('mouseenter', 'suggested-fiber-routes-main', () => {
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', 'suggested-fiber-routes-main', () => {
        map.getCanvas().style.cursor = ''
      })

      fetchCaFiberCoverage({ signal: controller.signal })
        .then((fiberGeoJson) => {
          if (!active) return
          const network = buildFiberNetwork(fiberGeoJson)
          const packetRoutes = buildPacketRoutes(fiberGeoJson)

          addCaFiberLayers(map, fiberGeoJson, network)
          moveLayersToFront(map, FIBER_LAYER_GROUPS.suggestedRoutes)
          if (map.getLayer('selected-county-outline')) {
            map.moveLayer('selected-county-outline')
          }
          applyFiberLayerVisibility(map, layerVisibilityRef.current)
          setNetworkStats({
            routes: fiberGeoJson.features.length,
            nodes: network.nodes.length,
            lengthKm: network.totalLengthKm,
            status: 'CA Geo-Portal fibre live',
          })

          const animatePackets = () => {
            const source = map.getSource('ca-fiber-packets')
            if (source && layerVisibilityRef.current.packets) {
              source.setData(packetGeoJson(packetRoutes, performance.now()))
            }
            packetAnimation = requestAnimationFrame(animatePackets)
          }
          animatePackets()

          map.on('click', 'ca-fiber-nodes-main', (event) => {
            const feature = event.features[0]
            const coordinates = feature.geometry.coordinates.slice()
            const props = feature.properties

            new maplibregl.Popup({
              closeButton: true,
              closeOnClick: true,
            })
              .setLngLat(coordinates)
              .setHTML(`
                <div style="font-family: DM Mono, monospace; color: #23313a;">
                  <strong>${props.id || 'CA fibre node'}</strong><br />
                  Type: ${props.type || 'endpoint'}<br />
                  Degree: ${props.degree || 1}<br />
                  Operators: ${props.operators || 'unknown'}<br />
                  Routes: ${props.routes || 'mapped fibre route'}
                </div>
              `)
              .addTo(map)
          })

          map.on('click', 'ca-fiber-routes-main', (event) => {
            const feature = event.features[0]
            const props = feature.properties
            const coordinate = event.lngLat

            new maplibregl.Popup({
              closeButton: true,
              closeOnClick: true,
            })
              .setLngLat(coordinate)
              .setHTML(`
                <div style="font-family: DM Mono, monospace; color: #23313a;">
                  <strong>${props.Name || props.LINE_NAME || 'CA fibre route'}</strong><br />
                  Operator: ${props.operator || 'unknown'}<br />
                  Length: ${Math.round(props.Length_km || 0).toLocaleString('en-KE')} km
                </div>
              `)
              .addTo(map)
          })

          map.on('mouseenter', 'ca-fiber-nodes-main', () => {
            map.getCanvas().style.cursor = 'pointer'
          })
          map.on('mouseleave', 'ca-fiber-nodes-main', () => {
            map.getCanvas().style.cursor = ''
          })
          map.on('mouseenter', 'ca-fiber-routes-main', () => {
            map.getCanvas().style.cursor = 'pointer'
          })
          map.on('mouseleave', 'ca-fiber-routes-main', () => {
            map.getCanvas().style.cursor = ''
          })
        })
        .catch((error) => {
          if (error.name === 'AbortError') return
          setNetworkStats((stats) => ({
            ...stats,
            status: 'CA fibre network unavailable',
          }))
          console.error('Could not load CA fiber data:', error)
        })
    })

    return () => {
      active = false
      controller.abort()
      map.off('idle', replayLayerVisibility)
      map.off('moveend', syncCameraMode)
      if (visibilityReplayFrame.current) {
        cancelAnimationFrame(visibilityReplayFrame.current)
      }
      if (searchAbortRef.current) {
        searchAbortRef.current.abort()
        searchAbortRef.current = null
      }
      if (searchMarkerRef.current) {
        searchMarkerRef.current.remove()
        searchMarkerRef.current = null
      }
      cancelAnimationFrame(packetAnimation)
      map.remove()
      mapRef.current = null
    }
  }, [countyGeoJson, countyFeatureCollection])

  const commitLayerVisibility = (nextVisibility) => {
    layerVisibilityRef.current = nextVisibility
    const map = mapRef.current
    if (map) {
      applyFiberLayerVisibility(map, nextVisibility)
      if (visibilityReplayFrame.current) {
        cancelAnimationFrame(visibilityReplayFrame.current)
      }
      visibilityReplayFrame.current = requestAnimationFrame(() => {
        if (mapRef.current === map) {
          applyFiberLayerVisibility(map, layerVisibilityRef.current)
        }
        visibilityReplayFrame.current = 0
      })
    }
    setLayerVisibility(nextVisibility)
  }

  const toggleLayerVisibility = (key) => {
    const currentVisibility = layerVisibilityRef.current
    commitLayerVisibility({
      ...currentVisibility,
      [key]: !currentVisibility[key],
    })
  }

  const showSuggestedOnly = () => {
    commitLayerVisibility({
      existingRoutes: false,
      nodes: false,
      packets: false,
      suggestedRoutes: true,
    })
  }

  const showAllLayers = () => {
    commitLayerVisibility({ ...DEFAULT_LAYER_VISIBILITY })
  }

  const setMapCameraMode = (mode) => {
    const map = mapRef.current
    cameraModeRef.current = mode
    setCameraMode(mode)

    if (!map) return

    try {
      map.easeTo({
        pitch: mode === 'side' ? 62 : 0,
        bearing: mode === 'side' ? -28 : 0,
        zoom: mode === 'side' ? Math.max(map.getZoom(), 12.4) : map.getZoom(),
        duration: 720,
        essential: true,
      })
    } catch (error) {
      console.warn('Camera mode change skipped:', error)
    }
  }

  const focusSearchResult = (result) => {
    const map = mapRef.current
    if (!map) return

    skipNextSearchRef.current = true
    setSearchQuery(result.name)
    setSearchResults([])
    setSearchStatus(`${result.type} selected.`)

    if (searchMarkerRef.current) {
      searchMarkerRef.current.remove()
    }

    const popup = new maplibregl.Popup({
      closeButton: true,
      closeOnClick: false,
      offset: 18,
    }).setHTML(`
      <div style="font-family: DM Mono, monospace; color: #23313a;">
        <strong>${escapeHtml(result.name)}</strong><br />
        ${escapeHtml(result.type)}<br />
        <span>${escapeHtml(result.label)}</span>
      </div>
    `)

    searchMarkerRef.current = new maplibregl.Marker({
      element: createSearchMarkerElement(),
      anchor: 'center',
    })
      .setLngLat(result.coordinate)
      .setPopup(popup)
      .addTo(map)

    popup.setLngLat(result.coordinate).addTo(map)

    try {
      if (result.boundingBox) {
        map.fitBounds(result.boundingBox, {
          padding: 92,
          maxZoom: 17,
          duration: 900,
        })
      } else {
        map.flyTo({
          center: result.coordinate,
          zoom: Math.max(map.getZoom(), 16),
          pitch: cameraModeRef.current === 'side' ? 62 : 0,
          bearing: cameraModeRef.current === 'side' ? map.getBearing() : 0,
          duration: 900,
          essential: true,
        })
      }
    } catch (error) {
      console.warn('Search result camera move skipped:', error)
    }
  }

  const handleSearchSubmit = (event) => {
    event.preventDefault()
    if (searchResults[0]) {
      focusSearchResult(searchResults[0])
      return
    }
    runPlaceSearch(searchQuery)
  }

  const mapControls = (
    <div className="maplibre-external-controls">
      <div className="maplibre-control-block maplibre-search-control-block" aria-label="Search map locations">
        <div className="layer-control-kicker">SEARCH MAP</div>
        <form className="map-search-form" onSubmit={handleSearchSubmit}>
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Building, street, landmark..."
            aria-label="Search Kenya map"
          />
          <button type="submit" disabled={isSearchLoading}>
            {isSearchLoading ? '...' : 'GO'}
          </button>
        </form>
        <div className="map-search-status">{searchStatus}</div>
        {searchResults.length > 0 && (
          <div className="map-search-results" aria-label="Search results">
            {searchResults.map((result) => (
              <button type="button" key={result.id} onClick={() => focusSearchResult(result)}>
                <strong>{result.name}</strong>
                <small>{result.label}</small>
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        className="maplibre-control-block maplibre-view-control-block"
        aria-label="Map camera view controls"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="layer-control-kicker">MAP VIEW</div>
        <div className="view-mode-buttons">
          {CAMERA_MODES.map(([mode, label, description]) => (
            <button
              type="button"
              key={mode}
              className={cameraMode === mode ? 'view-mode-active' : ''}
              onClick={() => setMapCameraMode(mode)}
            >
              <strong>{label}</strong>
              <small>{description}</small>
            </button>
          ))}
        </div>
      </div>

      <div
        className="maplibre-control-block maplibre-layer-control-block"
        aria-label="Fibre map layer controls"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="layer-control-kicker">FIBRE LAYERS</div>

        <div className="layer-control-list">
          {FIBER_LAYER_CONTROLS.map((control) => (
            <label className="layer-toggle" key={control.key}>
              <input
                type="checkbox"
                checked={layerVisibility[control.key]}
                onChange={() => toggleLayerVisibility(control.key)}
              />
              <span className="layer-toggle-switch" aria-hidden="true" />
              <span>
                <strong>{control.label}</strong>
                <small>{control.description}</small>
              </span>
            </label>
          ))}
        </div>

        <div className="layer-control-actions">
          <button type="button" onClick={showSuggestedOnly}>
            SUGGESTED ONLY
          </button>
          <button type="button" onClick={showAllLayers}>
            SHOW ALL
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="county-maplibre-view">
      <div ref={mapContainer} className="county-maplibre-canvas" />

      <button type="button" className="county-maplibre-back" onClick={onClose}>
        BACK TO COUNTY SHAPE
      </button>

      <div className="county-maplibre-stats">
        <div>{networkStats.status}</div>
        <strong>{networkStats.nodes.toLocaleString('en-KE')} nodes</strong>
        <span>
          {networkStats.routes.toLocaleString('en-KE')} routes / {Math.round(networkStats.lengthKm).toLocaleString('en-KE')} km
        </span>
      </div>

      {controlsPortalTarget ? createPortal(mapControls, controlsPortalTarget) : null}
    </div>
  )
}
