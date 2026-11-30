import { ImagePlus, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'
import {
  finishGesture,
  gesturePreview,
  modeFromModifiers,
  startGesture,
  updateGesture,
  type Gesture,
} from '../canvas/gesture.ts'
import { StageRenderer } from '../canvas/stageRenderer.ts'
import { beginLayerDrag, endLayerDrag, updateLayerDrag } from '../actions/layers.ts'
import { openDroppedFile, openImageCommand } from '../commands.ts'
import { hitTestLayer } from '../lib/layers.ts'
import { screenToDoc } from '../lib/view.ts'
import {
  getDocSize,
  openDialog,
  panBy,
  selectCurrentEntry,
  setActiveLayer,
  setViewport,
  setZoom,
  useEditor,
  zoomIn,
  zoomOut,
} from '../store/editor.ts'
import type { Point } from '../types/editor.ts'
import { Logo } from './Logo.tsx'

type Drag =
  | { kind: 'pan'; x: number; y: number }
  | { kind: 'layer'; x: number; y: number; startX: number; startY: number }
  | { kind: 'select'; gesture: Gesture }

/** Mantém o arrasto recebendo eventos mesmo com o ponteiro fora da área de trabalho. */
function capturePointer(element: HTMLElement, pointerId: number) {
  try {
    element.setPointerCapture(pointerId)
  } catch {
    // O ponteiro já foi solto (ou o evento é sintético): o arrasto segue sem captura.
  }
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('input, textarea, select, button, [contenteditable]') !== null
}

export function CanvasView() {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<StageRenderer | null>(null)
  const dragRef = useRef<Drag | null>(null)

  const hasDoc = useEditor((state) => state.history.index >= 0)
  const ready = useEditor((state) => state.ready)
  const tool = useEditor((state) => state.tool)
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [panning, setPanning] = useState(false)
  const [dropping, setDropping] = useState(false)

  const localPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = stageRef.current!.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  useEffect(() => {
    const renderer = new StageRenderer(canvasRef.current!, overlayRef.current!)
    rendererRef.current = renderer
    return () => {
      renderer.dispose()
      rendererRef.current = null
    }
  }, [])

  useEffect(() => {
    const stage = stageRef.current!
    const measure = () => setViewport({ width: stage.clientWidth, height: stage.clientHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    measure()
    return () => observer.disconnect()
  }, [])

  // Roda do mouse: desloca a imagem; com Ctrl ou Alt (ou gesto de pinça), aplica zoom no ponteiro.
  useEffect(() => {
    const stage = stageRef.current!
    const onWheel = (event: WheelEvent) => {
      if (!getDocSize()) return
      event.preventDefault()
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1
      const deltaX = event.deltaX * unit
      const deltaY = event.deltaY * unit
      if (event.ctrlKey || event.metaKey || event.altKey) {
        const rect = stage.getBoundingClientRect()
        const speed = Math.abs(deltaY) < 50 ? 0.01 : 0.0022
        const { zoom } = useEditor.getState().view
        setZoom(zoom * Math.exp(-deltaY * speed), { x: event.clientX - rect.left, y: event.clientY - rect.top })
      } else if (event.shiftKey && deltaX === 0) {
        panBy(-deltaY, 0)
      } else {
        panBy(-deltaX, -deltaY)
      }
    }
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => stage.removeEventListener('wheel', onWheel)
  }, [])

  // Espaço pressionado vira temporariamente a ferramenta Mão.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || isTyping(event.target)) return
      event.preventDefault()
      setSpaceHeld(true)
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpaceHeld(false)
    }
    const onBlur = () => setSpaceHeld(false)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const doc = getDocSize()
    if (!doc || dragRef.current) return
    const stage = stageRef.current!
    stage.focus({ preventScroll: true })
    const point = localPoint(event)
    // Lido direto do estado: a ferramenta pode ter mudado depois da última renderização.
    const { view, brushSize, tool } = useEditor.getState()

    const wantsPan = event.button === 1 || (event.button === 0 && (spaceHeld || tool === 'hand'))
    if (wantsPan) {
      event.preventDefault()
      const state = useEditor.getState()
      const entry = selectCurrentEntry(state)
      const docPoint = screenToDoc(view, point)
      // Com a Mão (sem Espaço), arrastar uma camada move o recorte; Espaço ou botão do meio deslocam a vista.
      if (event.button === 0 && tool === 'hand' && !spaceHeld && entry?.layers?.length) {
        const hit = hitTestLayer(entry.layers, docPoint)
        if (hit) {
          beginLayerDrag(hit.id)
          // Camada bloqueada só fica ativa; sem layerDrag, trata como pan da vista.
          if (useEditor.getState().layerDrag?.id === hit.id) {
            dragRef.current = {
              kind: 'layer',
              x: event.clientX,
              y: event.clientY,
              startX: event.clientX,
              startY: event.clientY,
            }
            capturePointer(stage, event.pointerId)
            setPanning(true)
            return
          }
          return
        }
        setActiveLayer(null)
      }
      dragRef.current = { kind: 'pan', x: event.clientX, y: event.clientY }
      capturePointer(stage, event.pointerId)
      setPanning(true)
      return
    }
    if (event.button !== 0) return

    if (tool === 'zoom') {
      if (event.altKey) zoomOut(point)
      else zoomIn(point)
      return
    }

    const gesture = startGesture(tool, screenToDoc(view, point), modeFromModifiers(event), brushSize, doc)
    if (!gesture) return
    dragRef.current = { kind: 'select', gesture }
    capturePointer(stage, event.pointerId)
    const renderer = rendererRef.current
    if (renderer) {
      renderer.preview = gesturePreview(gesture, doc)
      if (gesture.kind === 'stroke') renderer.maskPainted()
      else renderer.invalidateOverlay()
    }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    const renderer = rendererRef.current

    if (drag?.kind === 'pan') {
      panBy(event.clientX - drag.x, event.clientY - drag.y)
      drag.x = event.clientX
      drag.y = event.clientY
    } else if (drag?.kind === 'layer') {
      const { view } = useEditor.getState()
      const zoom = Math.max(view.zoom, 0.0001)
      updateLayerDrag((event.clientX - drag.startX) / zoom, (event.clientY - drag.startY) / zoom)
    } else if (drag?.kind === 'select') {
      const doc = getDocSize()
      if (doc) {
        const { view, brushSize } = useEditor.getState()
        // Os eventos agrupados pelo navegador deixam o traço do pincel mais suave.
        const samples = event.nativeEvent.getCoalescedEvents?.() ?? []
        for (const sample of samples.length > 0 ? samples : [event.nativeEvent]) {
          updateGesture(drag.gesture, screenToDoc(view, localPoint(sample)), brushSize)
        }
        if (renderer) {
          renderer.preview = gesturePreview(drag.gesture, doc)
          if (drag.gesture.kind === 'stroke') renderer.maskPainted()
        }
      }
    }

    if (renderer) {
      renderer.brushCursor = localPoint(event)
      renderer.invalidateOverlay()
    }
  }

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    if (stageRef.current?.hasPointerCapture(event.pointerId)) {
      stageRef.current.releasePointerCapture(event.pointerId)
    }
    if (drag.kind === 'pan') {
      setPanning(false)
      return
    }
    if (drag.kind === 'layer') {
      setPanning(false)
      void endLayerDrag()
      return
    }
    const renderer = rendererRef.current
    if (renderer) renderer.preview = null
    const doc = getDocSize()
    if (doc) finishGesture(drag.gesture, doc)
    renderer?.invalidateOverlay()
  }

  const onPointerLeave = () => {
    const renderer = rendererRef.current
    if (!renderer || dragRef.current) return
    renderer.brushCursor = null
    renderer.invalidateOverlay()
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDropping(false)
    const file = event.dataTransfer.files[0]
    if (file) openDroppedFile(file)
  }

  let cursor = 'default'
  if (hasDoc) {
    if (panning) cursor = 'grabbing'
    else if (spaceHeld || tool === 'hand') cursor = 'grab'
    else if (tool === 'zoom') cursor = 'zoom-in'
    else cursor = 'crosshair'
  }

  return (
    <main
      className={`stage${dropping ? ' dropping' : ''}`}
      ref={stageRef}
      tabIndex={-1}
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={onPointerLeave}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDropping(true)
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={onDrop}
    >
      <canvas className="stage-canvas" ref={canvasRef} />
      <canvas className="stage-overlay" ref={overlayRef} />

      {ready && !hasDoc && (
        <div className="empty-state">
          <Logo size={44} />
          <h1>Comece um projeto</h1>
          <p className="muted">
            Abra uma imagem para editar com IA ou gere uma do zero. Também dá para arrastar um arquivo para esta área.
          </p>
          <div className="empty-actions">
            <button type="button" className="btn btn-lg" onClick={openImageCommand}>
              <ImagePlus size={16} />
              Abrir imagem
            </button>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => openDialog('generate')}>
              <Sparkles size={16} />
              Gerar com IA
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
