import { useEffect, useRef, useState } from 'react';
import { GameBoy } from '@slurrps/prismboy';

export default function EmulatorPanel({ romBase64, romName, romPath, onRebuild }: { romBase64: string; romName: string; romPath: string; onRebuild: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const emulatorRef = useRef<GameBoy | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [scale, setScale] = useState<1 | 2 | 3 | 4>(2);

  useEffect(() => { emulatorRef.current?.setScale(scale); }, [scale]);
  useEffect(() => () => { emulatorRef.current?.destroy(); emulatorRef.current = null; }, []);

  function start() {
    if (!canvasRef.current) return;
    try {
      if (emulatorRef.current?.hasRom()) {
        if (running) { emulatorRef.current.pause(); setRunning(false); }
        else { emulatorRef.current.start(); setRunning(true); }
        return;
      }
      const emulator = new GameBoy({ useBootRom: true, autoSave: false });
      emulator.attachScreen(canvasRef.current, { scale, mode: 'integer' });
      emulator.attachKeyboard(window);
      const binary = atob(romBase64), bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
      emulator.loadRom(bytes);
      emulatorRef.current = emulator;
      emulator.start(); setRunning(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo iniciar el emulador.');
    }
  }

  useEffect(() => { start(); }, [romBase64]);

  function downloadRom() {
    const binary = atob(romBase64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const link = document.createElement('a'); link.href = url; link.download = romName; link.click(); URL.revokeObjectURL(url);
  }

  return <section className="emulator-panel">
    <header className="emulator-heading"><div><span className="eyebrow">BUILD · EMULADOR INTEGRADO</span><h1>{romName}</h1><p>ROM generada con GBDK y cargada en el emulador Game Boy Color.</p></div><div className="emulator-actions"><button type="button" className="sprite-export-c" onClick={onRebuild}>↻ Recompilar ROM</button><button type="button" className="sprite-export-c" onClick={downloadRom}>↓ Descargar ROM</button><button type="button" className="add-element-button" onClick={start}>{running ? 'Ⅱ Pausar' : emulatorRef.current?.hasRom() ? '▶ Continuar' : '▶ Iniciar'}</button></div></header>
    <div className="emulator-scale-controls"><strong>Tamaño del emulador</strong><div>{([1, 2, 3, 4] as const).map((value) => <button type="button" key={value} className={scale === value ? 'selected' : ''} aria-pressed={scale === value} onClick={() => setScale(value)}>{value}×</button>)}</div><span>{160 * scale} × {144 * scale} px · proporción 10:9</span></div>
    <div className="emulator-console"><div className="emulator-screen"><canvas ref={canvasRef} width={160} height={144} /><div className="emulator-screen-label">{running ? 'GAME BOY COLOR · EN EJECUCIÓN' : 'ROM LISTA · PULSA INICIAR'}</div></div><div className="emulator-help"><strong>Controles</strong><span>Flechas: mover · Z: A · X: B · Enter: Start · Shift: Select</span><small>{romPath}</small></div></div>
    {error && <p className="emulator-error" role="alert">{error}</p>}
  </section>;
}
