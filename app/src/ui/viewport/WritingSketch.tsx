/** A long message is pencilled in faintly at once, and the ink follows when it has been drawn. */
import { useSketch } from '../../build/inkClient';
import { layerMatrix } from '../../engine/Engine';
import { mat3Apply } from '../../render/glkit';
import { useStore } from '../../state/store';

export function WritingSketch() {
  const sketches = useSketch();
  const project = useStore((s) => s.project);
  const zoom = useStore((s) => s.ui.zoom);
  const panX = useStore((s) => s.ui.panX);
  const panY = useStore((s) => s.ui.panY);
  const layers = project.layers.filter((l) => sketches[l.id]);
  if (!layers.length) return null;
  const perMm = project.canvas.dpi / 25.4;
  return (
    <svg className="writing-sketch" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
      {layers.map((l) => {
        const m = layerMatrix(l, null);
        const o = mat3Apply(m, 0, 0), x = mat3Apply(m, perMm, 0), y = mat3Apply(m, 0, perMm);
        const matrix = [x[0] - o[0], x[1] - o[1], y[0] - o[0], y[1] - o[1], o[0], o[1]].map((v) => v * zoom);
        matrix[4] += panX;
        matrix[5] += panY;
        return (
          <g key={l.id} transform={`matrix(${matrix.join(' ')})`} fill="none" stroke="#5c5c66" strokeWidth={1} strokeLinecap="round" opacity={0.55}>
            {sketches[l.id].map((s, i) => (
              <polyline key={i} vectorEffect="non-scaling-stroke" points={[...s.points, s.points[s.points.length - 1]].map(([px, py]) => `${px},${py}`).join(' ')} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}
