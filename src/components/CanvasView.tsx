import { ImagePlus } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { StageRenderer } from '../canvas/stageRenderer.ts'
import { openDroppedFile, openImageCommand } from '../commands.ts'
import { getDocSize, panBy, setViewport, setZoom, useEditor, zoomIn, zoomOut } from '../store/editor.ts'
import type { Point } from '../types/editor.ts'
import { Logo } from './Logo.tsx'

type Drag = { kind: 'pan'; x: number; y: number }

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('input, textarea, select, button, [contenteditable]') !== null
}

export function CanvasView() {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<Drag | null>(null)

  const hasDoc = useEditor((state) => state.history.index >= 0)
  const tool = useEditor((state) => state.tool)
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [panning, setPanning] = useState(false)
  const [dropping, setDropping] = useState(false)

  const localPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = stageRef.current!.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  useEffect(() => {
    const renderer = new StageRenderer(canvasRef.current!)
    return () => renderer.dispose()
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
    if (!getDocSize() || dragRef.current) return
    const stage = stageRef.current!
    stage.focus({ preventScroll: true })
    const point = localPoint(event)

    const wantsPan = event.button === 1 || (event.button === 0 && (spaceHeld || tool === 'hand'))
    if (wantsPan) {
      event.preventDefault()
      dragRef.current = { kind: 'pan', x: event.clientX, y: event.clientY }
      stage.setPointerCapture(event.pointerId)
      setPanning(true)
      return
    }
    if (event.button !== 0) return

    if (tool === 'zoom') {
      if (event.altKey) zoomOut(point)
      else zoomIn(point)
    }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (drag?.kind === 'pan') {
      panBy(event.clientX - drag.x, event.clientY - drag.y)
      drag.x = event.clientX
      drag.y = event.clientY
    }
  }

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    dragRef.current = null
    setPanning(false)
    if (stageRef.current?.hasPointerCapture(event.pointerId)) {
      stageRef.current.releasePointerCapture(event.pointerId)
    }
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
      onDragOver={(event) => {
        event.preventDefault()
        setDropping(true)
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={onDrop}
    >
      <canvas className="stage-canvas" ref={canvasRef} />

      {!hasDoc && (
        <div className="empty-state">
          <Logo size={44} />
          <h1>Comece um projeto</h1>
          <p className="muted">Abra uma imagem para editar com IA, ou arraste um arquivo para esta área.</p>
          <div className="empty-actions">
            <button type="button" className="btn btn-lg" onClick={openImageCommand}>
              <ImagePlus size={16} />
              Abrir imagem
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
