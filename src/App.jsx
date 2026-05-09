import { useEffect, useMemo, useRef, useState } from 'react'
import { geoIdentity, geoPath } from 'd3-geo'
import countiesUrl from './data/kenya-counties.geojson?url'
import CountyMapLibreView from './CountyMapLibreView'
import { Folder } from './components/Folder-JS-CSS/Folder'

const countyRoutes = [
  ['Nairobi', 'Mombasa'],
  ['Nairobi', 'Nakuru'],
  ['Nairobi', 'Nyeri'],
  ['Nairobi', 'Machakos'],
  ['Nakuru', 'Kisumu'],
  ['Nakuru', 'Uasin Gishu'],
  ['Kisumu', 'Uasin Gishu'],
  ['Uasin Gishu', 'Turkana'],
  ['Nairobi', 'Garissa'],
  ['Garissa', 'Marsabit'],
  ['Mombasa', 'Kilifi'],
]

const countyCoverage = [
  ['Nairobi', 68],
  ['Mombasa', 54],
  ['Kisumu', 41],
  ['Nakuru', 38],
  ['Kakamega', 33],
  ['Uasin Gishu', 29],
  ['Garissa', 12],
  ['Turkana', 8],
]

const MAP_WIDTH = 760
const MAP_HEIGHT = 760

const formatClock = (d) =>
  d.toLocaleTimeString('en-KE', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })

const formatFileSize = (bytes) => {
  if (!bytes) return '0 KB'
  const units = ['B', 'KB', 'MB', 'GB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

function useCountUp(target, duration = 1600) {
  const [value, setValue] = useState(0)

  useEffect(() => {
    const start = performance.now()
    const animate = (now) => {
      const progress = Math.min((now - start) / duration, 1)
      const eased = 1 - (1 - progress) ** 3
      setValue(Math.round(target * eased))
      if (progress < 1) {
        requestAnimationFrame(animate)
      }
    }
    requestAnimationFrame(animate)
  }, [target, duration])

  return value
}

function AppNav({ currentView, onNavigate }) {
  const navItems = [
    ['landing', 'Overview'],
    ['statistics', 'Statistics'],
    ['data', 'Data'],
    ['map', 'Map'],
  ]

  return (
    <header className="landing-nav" aria-label="Primary navigation">
      <button type="button" className="landing-brand nav-brand-button" onClick={() => onNavigate('landing')}>
        <span className="landing-brand-mark" />
        <span>KenyaMap</span>
      </button>
      <nav className="landing-links" aria-label="Pages">
        {navItems.map(([view, label]) => (
          <button
            type="button"
            key={view}
            className={currentView === view ? 'nav-link-active' : ''}
            onClick={() => onNavigate(view)}
          >
            {label}
          </button>
        ))}
      </nav>
      <button
        type="button"
        className="landing-nav-button"
        onClick={() => onNavigate(currentView === 'map' ? 'landing' : 'map')}
      >
        {currentView === 'map' ? 'Overview' : 'Open map'}
      </button>
    </header>
  )
}

function LandingPage({ countyPaths, kenyaPath, routePaths, onEnterMap, onViewStats, onUploadData }) {
  const projectStats = [
    ['47', 'counties prepared for inspection'],
    ['3,163', 'mapped fibre nodes in the detailed layer'],
    ['1,602', 'route segments from the CA Geo-Portal'],
    ['33,924 km', 'estimated mapped fibre length'],
  ]

  const workflowSteps = [
    ['01', 'Collect', 'Pull fibre coverage and county boundaries from trusted public geospatial sources.'],
    ['02', 'Connect', 'Infer terminals, junctions, hubs, and route relationships from the fibre linework.'],
    ['03', 'Inspect', 'Zoom from the national view into a MapLibre street map with live packet movement.'],
  ]

  const featureCards = [
    ['National Coverage', 'Scan Kenya-wide county boundaries before opening the dense operational map.'],
    ['Fibre Routes', 'Trace mapped backbone and metro spans without congesting the first dashboard view.'],
    ['Live Simulation', 'Watch packet movement across routes to communicate network activity clearly.'],
    ['Node Intelligence', 'Distinguish hubs, junctions, and terminals through calm, readable map symbols.'],
  ]
  const marqueeItems = [
    'Communications Authority of Kenya ICT Services Coverage Geo-Portal',
    'County boundaries',
    'MapLibre street view',
    'Fibre nodes',
    'Route simulation',
    'Operations dashboard',
  ]

  return (
      <main className="landing-main">
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-network-scene" aria-hidden="true">
            <span className="landing-route route-a" />
            <span className="landing-route route-b" />
            <span className="landing-route route-c" />
            <span className="landing-node node-a" />
            <span className="landing-node node-b" />
            <span className="landing-node node-c" />
            <span className="landing-node node-d" />
          </div>

          <div className="landing-hero-content">
            <p className="landing-kicker">CA Geo-Portal coverage plus MapLibre inspection</p>
            <h1 id="landing-title">Kenya Map</h1>
            <p className="landing-copy">
              A professional dashboard for exploring national fibre optic coverage, county context,
              mapped nodes, route relationships, and simulated live traffic across Kenya.
            </p>
            <div className="landing-actions">
              <button type="button" className="landing-primary" onClick={onEnterMap}>
                Launch interactive map
              </button>
              <button type="button" className="landing-secondary" onClick={onViewStats}>
                View statistics
              </button>
              <button type="button" className="landing-secondary" onClick={onUploadData}>
                Upload data
              </button>
            </div>
          </div>

          <div className="landing-product-preview" aria-label="Project preview">
            <div className="preview-topbar">
              <span />
              <span />
              <span />
              <strong>Live fibre view</strong>
            </div>
            <div className="preview-map">
              {countyPaths.length > 0 ? (
                <svg
                  className="map-svg preview-map-svg"
                  viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                  width={MAP_WIDTH}
                  height={MAP_HEIGHT}
                  aria-label="Preview map of Kenya fibre routes"
                >
                  <defs>
                    <filter id="glow-soft" x="-50%" y="-50%" width="200%" height="200%">
                      <feGaussianBlur stdDeviation="3" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                    <filter id="route-glow" x="-50%" y="-50%" width="200%" height="200%">
                      <feGaussianBlur stdDeviation="2" result="r-blur" />
                      <feMerge>
                        <feMergeNode in="r-blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  <g className="map-scene preview-map-scene">
                    {countyPaths.map((county, i) => (
                      <path
                        key={county.name}
                        className="kenya-land county-polygon"
                        d={county.d}
                        style={{ fill: county.fill, animationDelay: `${0.1 + i * 0.012}s` }}
                      />
                    ))}
                    {countyPaths.map((county) => (
                      <path key={`${county.name}-preview-stroke`} className="county-border" d={county.d} />
                    ))}

                    {routePaths.map((path) => (
                      <path key={path.id} id={`preview-${path.id}`} className="route-line" d={path.d} />
                    ))}
                    {routePaths.map((path, i) => (
                      <circle key={`preview-packet-${path.id}`} className="packet preview-packet-dot" r="3">
                        <animateMotion dur={`${3.2 + (i % 3) * 0.7}s`} repeatCount="indefinite" path={path.d} />
                      </circle>
                    ))}

                    <path
                      className="kenya-outline preview-kenya-outline"
                      d={kenyaPath}
                    />
                  </g>
                </svg>
              ) : (
                <div className="preview-map-loading">Loading Kenya GeoJSON map...</div>
              )}
            </div>
            <div className="preview-metrics">
              <div>
                <span>Mapped nodes</span>
                <strong>3,163</strong>
              </div>
              <div>
                <span>Routes</span>
                <strong>1,602</strong>
              </div>
              <div>
                <span>Status</span>
                <strong>Live</strong>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-stats" id="coverage" aria-label="Project coverage summary">
          {projectStats.map(([value, label]) => (
            <div className="landing-stat" key={label}>
              <strong>{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </section>

        <section className="landing-section landing-workflow" id="workflow">
          <div className="landing-section-copy">
            <p className="landing-kicker">Built for inspection</p>
            <h2>From national context to street-level fibre routes.</h2>
            <p>
              The experience keeps the first map readable, then moves detailed nodes and fibre
              connections into the MapLibre view where dense route data can breathe.
            </p>
          </div>
          <div className="workflow-list">
            {workflowSteps.map(([number, title, text]) => (
              <article className="workflow-item" key={title}>
                <span>{number}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-marquee" aria-label="Data and platform sources">
          <div className="marquee-track">
            {[...marqueeItems, ...marqueeItems].map((item, index) => (
              <span key={`${item}-${index}`}>{item}</span>
            ))}
          </div>
        </section>

        <section className="landing-section landing-features" id="insight">
          <div className="landing-section-copy">
            <p className="landing-kicker">Operational clarity</p>
            <h2>Designed to make infrastructure easier to read.</h2>
          </div>
          <div className="feature-grid">
            {featureCards.map(([title, text]) => (
              <article className="feature-card" key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
  )
}

function StatisticsPage({ onEnterMap }) {
  const [selectedCountyName, setSelectedCountyName] = useState('Nairobi')
  const countyCount = useCountUp(47)
  const nodeCount = useCountUp(3163)
  const routeCount = useCountUp(1602)
  const fibreKm = useCountUp(33924)
  const uptime = useCountUp(997)

  const kpis = [
    ['Counties indexed', countyCount.toLocaleString('en-KE'), 'National county geometry ready for inspection'],
    ['Mapped nodes', nodeCount.toLocaleString('en-KE'), 'Hubs, junctions, and terminals inferred from fibre linework'],
    ['Route segments', routeCount.toLocaleString('en-KE'), 'CA Geo-Portal fibre spans rendered in MapLibre'],
    ['Mapped length', `${fibreKm.toLocaleString('en-KE')} km`, 'Estimated fibre length represented in the current layer'],
  ]
  const countyComparison = [
    { county: 'Nairobi', coverage: 68, density: 124, nodes: 684 },
    { county: 'Mombasa', coverage: 54, density: 96, nodes: 428 },
    { county: 'Kisumu', coverage: 41, density: 71, nodes: 286 },
    { county: 'Nakuru', coverage: 38, density: 64, nodes: 241 },
    { county: 'Kakamega', coverage: 33, density: 52, nodes: 196 },
    { county: 'Uasin Gishu', coverage: 29, density: 47, nodes: 174 },
    { county: 'Garissa', coverage: 12, density: 18, nodes: 82 },
    { county: 'Turkana', coverage: 8, density: 11, nodes: 49 },
  ]
  const selectedCountyStats = countyComparison.find((item) => item.county === selectedCountyName) ?? countyComparison[0]
  const maxDensity = Math.max(...countyComparison.map((item) => item.density))
  const maxNodes = Math.max(...countyComparison.map((item) => item.nodes))
  const comparisonMetrics = [
    ['Fibre density', `${selectedCountyStats.density} km / 100k`, selectedCountyStats.density, maxDensity],
    ['Coverage', `${selectedCountyStats.coverage}%`, selectedCountyStats.coverage, 100],
    ['Node count', selectedCountyStats.nodes.toLocaleString('en-KE'), selectedCountyStats.nodes, maxNodes],
  ]
  const trendCards = [
    ['Routes added', '+128', 'Last 90 days', [22, 34, 48, 66, 84, 103, 128], 'trend-blue'],
    ['Nodes discovered', '+412', 'New inferred endpoints', [58, 92, 134, 190, 248, 326, 412], 'trend-teal'],
    ['Coverage improvement', '+7.4%', 'County readiness gain', [1.1, 2.4, 3.2, 4.8, 5.6, 6.3, 7.4], 'trend-coral'],
  ]

  return (
    <main className="statistics-page">
      <section className="stats-hero">
        <div>
          <p className="landing-kicker">Network intelligence</p>
          <h1>Statistics that explain the fibre atlas.</h1>
          <p>
            Track the visible operational model behind the map: county coverage, fibre density,
            node volume, uptime messaging, and progress over time.
          </p>
          <button type="button" className="landing-primary" onClick={onEnterMap}>
            Inspect the map
          </button>
        </div>

        <div className="stats-orbit-card" aria-label="Animated network summary">
          <div className="stats-orbit">
            <span className="orbit-ring orbit-ring-one" />
            <span className="orbit-ring orbit-ring-two" />
            <span className="orbit-center" />
            <span className="orbit-node orbit-node-one" />
            <span className="orbit-node orbit-node-two" />
            <span className="orbit-node orbit-node-three" />
          </div>
          <div className="stats-orbit-copy">
            <span>Live model</span>
            <strong>{(uptime / 10).toFixed(1)}%</strong>
            <p>Displayed uptime target for the simulated operational dashboard.</p>
          </div>
        </div>
      </section>

      <section className="stats-kpi-grid" aria-label="Key statistics">
        {kpis.map(([label, value, detail]) => (
          <article className="stats-kpi-card" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <p>{detail}</p>
          </article>
        ))}
      </section>

      <section className="stats-insight-grid stats-comparison-section">
        <article className="stats-panel stats-comparison-panel">
          <div className="stats-panel-heading">
            <p className="landing-kicker">County comparison</p>
            <h2>Compare fibre density, coverage, and node count</h2>
          </div>

          <div className="stats-county-filter" aria-label="Select county to compare">
            {countyComparison.map(({ county }) => (
              <button
                type="button"
                key={county}
                className={selectedCountyName === county ? 'stats-county-filter-active' : ''}
                onClick={() => setSelectedCountyName(county)}
              >
                {county}
              </button>
            ))}
          </div>

          <div className="stats-comparison-readout">
            <strong>{selectedCountyStats.county}</strong>
            <span>Selected county benchmark</span>
          </div>

          <div className="stats-bars stats-comparison-bars">
            {comparisonMetrics.map(([label, value, amount, max], index) => (
              <div className="stats-bar-row" key={label} style={{ animationDelay: `${index * 0.08}s` }}>
                <span>{label}</span>
                <div className="stats-bar-track">
                  <div className="stats-bar-fill" style={{ '--bar-width': `${(amount / max) * 100}%` }} />
                </div>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="stats-trend-grid" aria-label="Network trend cards">
        {trendCards.map(([label, value, detail, points, tone]) => (
          <article className={`stats-trend-card ${tone}`} key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{detail}</small>
            <div className="stats-sparkline" aria-hidden="true">
              {points.map((point, index) => (
                <i
                  key={`${label}-${index}`}
                  style={{
                    height: `${28 + (Number(point) / Number(points.at(-1))) * 54}px`,
                    animationDelay: `${index * 0.05}s`,
                  }}
                />
              ))}
            </div>
          </article>
        ))}
      </section>
    </main>
  )
}

function FiberLegendPanel() {
  const routeItems = [
    ['legend-line legend-line-existing', 'Existing CA route', 'Published fibre span from the CA Geo-Portal layer.'],
    ['legend-line legend-line-suggested', 'Suggested route', 'Planning candidate aligned to visible roads and building context.'],
    ['legend-dot legend-dot-packet', 'Live transfer', 'Simulated packet movement across active fibre spans.'],
  ]
  const nodeItems = [
    ['legend-node legend-node-hub', 'Hub', 'High-degree fibre node with multiple route connections.'],
    ['legend-node legend-node-junction', 'Junction', 'Intermediate connection point between route segments.'],
    ['legend-node legend-node-terminal', 'Terminal', 'Endpoint or lower-degree node on the fibre layer.'],
  ]

  return (
    <section className="panel fiber-legend-panel" aria-label="Fibre map legend">
      <div className="panel-title">FIBRE LEGEND</div>
      <div className="fiber-legend-list">
        {routeItems.map(([sampleClass, label, detail]) => (
          <div className="fiber-legend-row" key={label}>
            <span className="fiber-legend-sample" aria-hidden="true">
              <i className={sampleClass} />
            </span>
            <span>
              <strong>{label}</strong>
              <small>{detail}</small>
            </span>
          </div>
        ))}
      </div>

      <div className="fiber-legend-divider" />

      <div className="fiber-legend-list">
        {nodeItems.map(([sampleClass, label, detail]) => (
          <div className="fiber-legend-row" key={label}>
            <span className="fiber-legend-sample" aria-hidden="true">
              <i className={sampleClass} />
            </span>
            <span>
              <strong>{label}</strong>
              <small>{detail}</small>
            </span>
          </div>
        ))}
      </div>

      <div className="fiber-legend-note">
        Buildings and roads are basemap context used to make suggested routes more realistic.
      </div>
    </section>
  )
}

function DataUploadPage({ onEnterMap }) {
  const inputRef = useRef(null)
  const [files, setFiles] = useState([])
  const [isDragging, setIsDragging] = useState(false)

  const uploadFormats = ['GeoJSON', 'CSV', 'KML', 'Shapefile ZIP']
  const pipelineSteps = [
    ['01', 'Upload', 'Bring in fibre routes, node inventories, demand points, or coverage evidence.'],
    ['02', 'Validate', 'Check geometry type, coordinate fields, file size, and required metadata before mapping.'],
    ['03', 'Preview', 'Stage accepted data for MapLibre layers, suggested routes, and later routing algorithms.'],
  ]

  const addFiles = (fileList) => {
    const nextFiles = Array.from(fileList ?? []).map((file) => ({
      id: `${file.name}-${file.size}-${file.lastModified}`,
      name: file.name,
      size: file.size,
      type: file.type || 'data file',
      extension: file.name.includes('.') ? file.name.split('.').pop().toUpperCase() : 'DATA',
    }))

    setFiles((current) => {
      const known = new Set(current.map((file) => file.id))
      return [...current, ...nextFiles.filter((file) => !known.has(file.id))]
    })
  }

  const openFilePicker = () => {
    inputRef.current?.click()
  }

  const clearFiles = () => {
    setFiles([])
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const handleDrop = (event) => {
    event.preventDefault()
    setIsDragging(false)
    addFiles(event.dataTransfer.files)
  }

  const totalSize = files.reduce((sum, file) => sum + file.size, 0)

  return (
    <main className="data-page">
      <section className="data-hero">
        <div className="data-hero-copy">
          <p className="landing-kicker">Dataset intake</p>
          <h1>Upload the data that will power route intelligence.</h1>
          <p>
            Upload data so analysts can prepare fibre routes, node lists,
            population layers, and future optimisation inputs before sending them into the map.
          </p>
          <div className="data-format-row" aria-label="Supported upload formats">
            {uploadFormats.map((format) => (
              <span key={format}>{format}</span>
            ))}
          </div>
        </div>

        <section
          className={`upload-dropzone ${isDragging ? 'upload-dropzone-active' : ''}`}
          aria-label="Upload data files"
          onDragEnter={(event) => {
            event.preventDefault()
            setIsDragging(true)
          }}
          onDragOver={(event) => {
            event.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <div className="upload-folder-stage" aria-hidden="true">
            <Folder
              color="#2d6f99"
              size={1.24}
              className="upload-folder"
              items={[
                <span key="geojson">GEO</span>,
                <span key="nodes">CSV</span>,
                <span key="routes">KML</span>,
              ]}
            />
          </div>

          <div className="upload-dropzone-copy">
            <strong>{files.length ? `${files.length} file${files.length > 1 ? 's' : ''} staged` : 'Drop data files here'}</strong>
            <span>{files.length ? `${formatFileSize(totalSize)} ready for validation` : 'GeoJSON, CSV, KML, or zipped shapefiles'}</span>
          </div>

          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".geojson,.json,.csv,.kml,.kmz,.zip"
            onChange={(event) => addFiles(event.target.files)}
          />

          <div className="upload-actions">
            <button type="button" className="landing-primary" onClick={openFilePicker}>
              Choose files
            </button>
            <button type="button" className="landing-secondary" onClick={clearFiles}>
              Clear
            </button>
          </div>
        </section>
      </section>

      <section className="data-workbench">
        <article className="data-panel uploaded-files-panel">
          <div className="data-panel-heading">
            <p className="landing-kicker">Upload queue</p>
            <h2>{files.length ? 'Files staged for validation' : 'No files uploaded yet'}</h2>
          </div>

          <div className="uploaded-file-list">
            {files.length ? (
              files.map((file) => (
                <div className="uploaded-file-row" key={file.id}>
                  <span>{file.extension}</span>
                  <div>
                    <strong>{file.name}</strong>
                    <small>{file.type} / {formatFileSize(file.size)}</small>
                  </div>
                  <em>Queued</em>
                </div>
              ))
            ) : (
              <div className="upload-empty-state">
                <strong>Start with coverage, node, or demand data.</strong>
                <span>Uploaded files will be queued for validation.</span>
              </div>
            )}
          </div>
        </article>

        <article className="data-panel upload-pipeline-panel">
          <div className="data-panel-heading">
            <p className="landing-kicker">Import pipeline</p>
            <h2>How this page should feed the atlas</h2>
          </div>

          <div className="upload-pipeline-list">
            {pipelineSteps.map(([number, title, text]) => (
              <div className="upload-pipeline-step" key={title}>
                <span>{number}</span>
                <div>
                  <strong>{title}</strong>
                  <p>{text}</p>
                </div>
              </div>
            ))}
          </div>

          <button type="button" className="status-link-button" onClick={onEnterMap}>
            OPEN MAP PREVIEW
          </button>
        </article>
      </section>
    </main>
  )
}

function App() {
  const [currentView, setCurrentView] = useState('landing')
  const [showMapLibre, setShowMapLibre] = useState(false)
  const [clock, setClock] = useState(formatClock(new Date()))
  const [liveNodes, setLiveNodes] = useState(4892)
  const [countiesData, setCountiesData] = useState(null)
  const [activeCounty, setActiveCounty] = useState('Nairobi')
  const [selectedCounty, setSelectedCounty] = useState(null)
  const [isMapTransitioning, setIsMapTransitioning] = useState(false)
  const [mapControlsHost, setMapControlsHost] = useState(null)
  const mapTransitionTimer = useRef(null)

  const addresses = useCountUp(1247836)
  const activeNodes = useCountUp(4892)
  const countiesCovered = useCountUp(31)
  const savings = useCountUp(847)

  useEffect(() => {
    const timer = setInterval(() => setClock(formatClock(new Date())), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const timer = setInterval(() => {
      const delta = Math.floor(Math.random() * 13) + 1
      setLiveNodes((prev) => prev + delta)
    }, 3200)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    fetch(countiesUrl)
      .then((res) => res.json())
      .then((data) => {
        if (active) {
          setCountiesData(data)
        }
      })
      .catch(() => {
        if (active) {
          setCountiesData({ type: 'FeatureCollection', features: [] })
        }
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(
    () => () => {
      if (mapTransitionTimer.current) {
        clearTimeout(mapTransitionTimer.current)
      }
    },
    [],
  )

  const { countyPaths, kenyaPath, routePaths } = useMemo(() => {
    if (!countiesData) {
      return {
        countyPaths: [],
        kenyaPath: '',
        routePaths: [],
      }
    }

    const projection = geoIdentity()
      .reflectY(true)
      .fitExtent(
      [
        [40, 30],
        [MAP_WIDTH - 40, MAP_HEIGHT - 28],
      ],
      countiesData,
      )
    const pathGen = geoPath(projection)
    const countyFillPalette = [
      'rgba(185, 211, 204, 0.96)',
      'rgba(188, 207, 219, 0.96)',
      'rgba(210, 202, 220, 0.96)',
      'rgba(221, 206, 185, 0.96)',
      'rgba(198, 220, 196, 0.96)',
    ]

    const countyFeatures = countiesData.features.map((feature, i) => {
      const [cx, cy] = pathGen.centroid(feature)
      const bounds = pathGen.bounds(feature)
      return {
        name: feature.properties?.shapeName ?? feature.properties?.name ?? `County ${i + 1}`,
        d: pathGen(feature) ?? '',
        fill: countyFillPalette[i % countyFillPalette.length],
        centroid: [cx, cy],
        bounds,
      }
    })
    const countyByName = Object.fromEntries(countyFeatures.map((county) => [county.name, county]))

    const routes = countyRoutes
      .map(([from, to], idx) => {
        const a = countyByName[from]
        const b = countyByName[to]
        if (!a || !b) {
          return null
        }
        const [ax, ay] = a.centroid
        const [bx, by] = b.centroid
        return {
          id: `route-${idx}`,
          d: `M ${ax.toFixed(2)} ${ay.toFixed(2)} L ${bx.toFixed(2)} ${by.toFixed(2)}`,
        }
      })
      .filter(Boolean)

    return {
      countyPaths: countyFeatures,
      kenyaPath: pathGen(countiesData) ?? '',
      routePaths: routes,
    }
  }, [countiesData])

  const selectedCountyFeature = useMemo(
    () => countyPaths.find((county) => county.name === selectedCounty) ?? null,
    [countyPaths, selectedCounty],
  )
  const selectedCountyGeoJson = useMemo(() => {
    if (!countiesData || !selectedCounty) return null
    return (
      countiesData.features.find(
        (feature) =>
          feature.properties?.shapeName === selectedCounty ||
          feature.properties?.name === selectedCounty,
      ) || null
    )
  }, [countiesData, selectedCounty])

  const mapTransform = useMemo(() => {
    if (!selectedCountyFeature) {
      return 'translate(0px, 0px) scale(1)'
    }
    const [[x0, y0], [x1, y1]] = selectedCountyFeature.bounds
    const width = Math.max(x1 - x0, 1)
    const height = Math.max(y1 - y0, 1)
    const margin = 80
    const scale = Math.min((MAP_WIDTH - margin * 2) / width, (MAP_HEIGHT - margin * 2) / height)
    const translateX = (MAP_WIDTH - width * scale) / 2 - x0 * scale
    const translateY = (MAP_HEIGHT - height * scale) / 2 - y0 * scale
    return `translate(${translateX}px, ${translateY}px) scale(${scale})`
  }, [selectedCountyFeature])

  const inCountyFocusMode = Boolean(selectedCountyFeature)
  const hideNetworkLayers = inCountyFocusMode || isMapTransitioning
  const isDetailedMapVisible = Boolean(showMapLibre && selectedCountyGeoJson)

  const beginMapTransition = () => {
    if (mapTransitionTimer.current) {
      clearTimeout(mapTransitionTimer.current)
    }
    setIsMapTransitioning(true)
    mapTransitionTimer.current = setTimeout(() => {
      setIsMapTransitioning(false)
      mapTransitionTimer.current = null
    }, 460)
  }

  const selectCounty = (countyName) => {
    setActiveCounty(countyName)
    setSelectedCounty(countyName)
    beginMapTransition()
  }

  const returnToKenya = () => {
    setSelectedCounty(null)
    setShowMapLibre(false)
    beginMapTransition()
  }

  const navigateTo = (view) => {
    setCurrentView(view)
  }

  if (currentView === 'landing') {
    return (
      <div className="landing-page">
        <AppNav currentView={currentView} onNavigate={navigateTo} />
        <LandingPage
          countyPaths={countyPaths}
          kenyaPath={kenyaPath}
          routePaths={routePaths}
          onEnterMap={() => navigateTo('map')}
          onViewStats={() => navigateTo('statistics')}
          onUploadData={() => navigateTo('data')}
        />
      </div>
    )
  }

  if (currentView === 'statistics') {
    return (
      <div className="app-page statistics-shell">
        <AppNav currentView={currentView} onNavigate={navigateTo} />
        <StatisticsPage onEnterMap={() => navigateTo('map')} />
      </div>
    )
  }

  if (currentView === 'data') {
    return (
      <div className="app-page data-shell">
        <AppNav currentView={currentView} onNavigate={navigateTo} />
        <DataUploadPage onEnterMap={() => navigateTo('map')} />
      </div>
    )
  }

  return (
    <div className="app-page map-page">
      <AppNav currentView={currentView} onNavigate={navigateTo} />
      <main className="dashboard">
        <div className="dashboard-layout">
        <aside className="dashboard-rail dashboard-rail-left">
          <section className="panel county-focus-panel">
            <div className="panel-title">{inCountyFocusMode ? 'COUNTY FOCUS' : 'HOVER COUNTY'}</div>
            <div className="county-focus-name">{activeCounty || '---'}</div>
            <div className="county-focus-note">
              {inCountyFocusMode
                ? 'Focused county view. Return to Kenya or open the detailed street map.'
                : 'Hover to preview a county. Select one to inspect it in focus mode.'}
            </div>
            {inCountyFocusMode && (
              <div className="county-actions">
                <button type="button" className="county-action-button" onClick={returnToKenya}>
                  BACK TO KENYA
                </button>
                <button
                  type="button"
                  className="county-action-button county-action-button-primary"
                  onClick={() => setShowMapLibre(true)}
                >
                  VIEW COUNTY MAP
                </button>
              </div>
            )}
          </section>

          {isDetailedMapVisible ? (
            <section
              className="panel map-controls-panel"
              ref={setMapControlsHost}
              aria-label="Detailed map controls"
            />
          ) : (
            <section className="panel metric-panel">
              <div className="metric-label">ADDRESSES GENERATED</div>
              <div className="metric-value">{addresses.toLocaleString('en-KE')}</div>
              <div className="metric-sep" />
              <div className="metric-label">FIBER NODES ACTIVE</div>
              <div className="metric-value">{activeNodes.toLocaleString('en-KE')}</div>
              <div className="metric-sep" />
              <div className="metric-label">COUNTIES COVERED</div>
              <div className="metric-value">{countiesCovered} / 47</div>
              <div className="metric-sep" />
              <div className="metric-label">ESTIMATED SAVINGS</div>
              <div className="metric-value">KSh {savings}M</div>
            </section>
          )}
        </aside>

        <section className="map-stage" aria-label="Kenya network map">
          <div className="map-wrap">
            <div className="map-frame">
              {isDetailedMapVisible ? (
                <CountyMapLibreView
                  countyGeoJson={selectedCountyGeoJson}
                  onClose={() => setShowMapLibre(false)}
                  controlsPortalTarget={mapControlsHost}
                />
              ) : (
                <svg
                  className="map-svg"
                  viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                  width={MAP_WIDTH}
                  height={MAP_HEIGHT}
                >
                  <defs>
                    <filter id="glow-soft" x="-50%" y="-50%" width="200%" height="200%">
                      <feGaussianBlur stdDeviation="3" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                    <filter id="route-glow" x="-50%" y="-50%" width="200%" height="200%">
                      <feGaussianBlur stdDeviation="2" result="r-blur" />
                      <feMerge>
                        <feMergeNode in="r-blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  <g className="map-scene" style={{ transform: mapTransform }}>
                    {countyPaths.map((county, i) => (
                      <path
                        key={county.name}
                        className={`kenya-land county-polygon ${activeCounty === county.name ? 'county-active' : ''} ${
                          inCountyFocusMode && selectedCounty !== county.name ? 'county-hidden' : ''
                        }`}
                        d={county.d}
                        style={{ fill: county.fill, animationDelay: `${0.2 + i * 0.02}s` }}
                        onMouseEnter={() => {
                          if (!inCountyFocusMode) setActiveCounty(county.name)
                        }}
                        onClick={() => {
                          selectCounty(county.name)
                        }}
                      />
                    ))}
                    {countyPaths.map((county) => (
                      <path
                        key={`${county.name}-stroke`}
                        className={`county-border${inCountyFocusMode ? ' in-county-focus' : ''} ${
                          inCountyFocusMode && selectedCounty !== county.name ? 'county-hidden' : ''
                        }`}
                        d={county.d}
                      />
                    ))}

                    {routePaths.map((path) => (
                      <path
                        key={path.id}
                        id={path.id}
                        className={`route-line ${hideNetworkLayers ? 'map-layer-hidden' : ''}`}
                        d={path.d}
                      />
                    ))}
                    {routePaths.map((path, i) => (
                      <circle
                        key={`packet-${path.id}`}
                        className={`packet ${hideNetworkLayers ? 'map-layer-hidden' : ''}`}
                        r="3"
                      >
                        <animateMotion dur={`${2.8 + (i % 3) * 0.7}s`} repeatCount="indefinite" path={path.d} />
                      </circle>
                    ))}

                    <path className={`kenya-outline ${hideNetworkLayers ? 'map-layer-hidden' : ''}`} d={kenyaPath} />
                  </g>
                </svg>
              )}
            </div>
          </div>
        </section>

        <aside className="dashboard-rail dashboard-rail-right">
          <section className="panel status-panel">
            <div className="online-row">
              <span className="dot" />
              <span>SYSTEM ONLINE</span>
            </div>
            <div className="clock">{clock}</div>
            <div>NOFBI NETWORK</div>
            <div>UPTIME: 99.7%</div>
            <button type="button" className="status-link-button" onClick={() => setCurrentView('landing')}>
              PROJECT OVERVIEW
            </button>
          </section>

          {!isDetailedMapVisible && (
            <>
              <section className="panel live-nodes">
                <div className="live-value">{liveNodes.toLocaleString('en-KE')}</div>
                <div className="live-label">ACTIVE NODES</div>
              </section>

              <section className="panel coverage-panel">
                <div className="panel-title">COVERAGE BY COUNTY</div>
                {countyCoverage.map(([county, pct], i) => (
                  <div key={county} className="coverage-row" style={{ animationDelay: `${1 + i * 0.08}s` }}>
                    <span>{county}</span>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <span>{pct}%</span>
                  </div>
                ))}
              </section>
            </>
          )}

          {isDetailedMapVisible && <FiberLegendPanel />}
        </aside>
        </div>
      </main>
    </div>
  )
}

export default App
