/** "An advent calendar", behind a switch (?advent=1): one button. The code that draws it is loaded when first used. */
import { useState } from 'react';
import { useStore } from '../../state/store';
import { Button, Spinner, StickyNote } from '../../ui/kit';

export function SendAdvent() {
  const project = useStore((s) => s.project);
  const [stage, setStage] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const save = async () => {
    setDone(null);
    setStage('Ruling the doors…');
    try {
      const [{ makeAdvent }, { download }] = await Promise.all([import('../make'), import('../../export/run')]);
      const made = await makeAdvent(project, { onStage: setStage });
      const url = URL.createObjectURL(made.blob);
      download(url, made.file);
      setDone(`Saved ${made.file} (${(made.blob.size / 1e6).toFixed(1)} MB) to your downloads.`);
    } catch (e) {
      setDone(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setStage(null);
    }
  };
  return (
    <div className="advent-send">
      <Button variant="primary" size="lg" icon="download" onClick={() => void save()} disabled={!!stage}>
        Make it an advent calendar
      </Button>
      {stage && <Spinner label={stage} />}
      {done && (
        <StickyNote seed="advent-done" color="#d9f2c4">
          {done}
        </StickyNote>
      )}
    </div>
  );
}
