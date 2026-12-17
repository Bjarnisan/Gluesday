/** New project: name, card size, style. OWNER: UI theme agent. PLACEHOLDER. */
import { useState } from 'react';
import { useStore } from '../../state/store';
import { Button, Dialog, Select } from '../kit';
import { STYLES } from '../../model/styles';
import { CANVAS_PRESETS } from '../../model/units';
import { createProject } from '../../model/factory';
import { clearAssets } from '../../assets/assetStore';

export function NewProjectDialog() {
  const close = useStore((s) => s.closeDialog);
  const setProject = useStore((s) => s.setProject);
  const [style, setStyle] = useState('diorama');
  const [preset, setPreset] = useState('5x7-portrait');
  return (
    <Dialog
      title="New card"
      onClose={close}
      footer={
        <Button
          variant="primary"
          onClick={() => {
            clearAssets();
            setProject(createProject({ styleId: style, presetId: preset }));
            close();
          }}
        >
          Create
        </Button>
      }
    >
      <Select label="Style" value={style} options={STYLES.map((s) => ({ value: s.id, label: s.name, hint: s.description }))} onChange={setStyle} />
      <Select label="Card size" value={preset} options={CANVAS_PRESETS.map((c) => ({ value: c.id, label: c.name }))} onChange={setPreset} />
    </Dialog>
  );
}
