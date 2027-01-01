/**
 * Top menu bar (File / Edit / Style / AI / View / Help): a strip of paper across the top with the
 * cut-out logo, handwritten menu labels that open notepad drop-downs, the editable project name
 * (name tag + unsaved marker), the "All settings" switch (Simple / All settings) and quick buttons. Also installs the Ctrl
 * accelerators.
 * OWNER: UI theme agent.
 */
import { DUPLICATE_HINT } from '../panels/layerOps';
import { openSnowflake } from '../../snowflake/ops';
import { foldItems } from '../pages/pageMenu';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../../state/store';
import { APP_LOGO_SEED, APP_NAME, CutoutTitle, IconButton, PaperSheet } from '../kit';
import { STYLES } from '../../model/styles';
import { isBehind } from '../../model/candle';
import { behindMenuItems } from '../candle/ops';
import { UI_THEMES } from '../theme/themes';
import { useUiTheme } from '../theme/useUiTheme';
import { NotepadMenu, type MenuItem } from './NotepadMenu';
import { useExit } from '../kit/useExit';
import { groupEditItems, groupMenuState } from './groupMenu';
import { useMenuUi } from './menuStore';
import * as A from './actions';
import { ARRANGE_HINT, arrangeCard, canArrange } from '../../state/arrange';
import { EDIT_MODES, EDIT_MODE_NAME, EDIT_MODE_TIP } from '../../state/mode';
import { capital } from '../../util/capital';
import { useRenderMode } from '../../state/renderMode';
import { cardMode } from '../panels/holdState';
import { startCardFromPhoto } from '../dialogs/photoStart';
import { startDrawing } from '../../drawing/start';
import { startPhotoParts } from '../../parts/start';
import { useToolPrefs } from '../panels/toolPrefs';
import { requestEditMode } from './ModeSwitch';
import { tidyItems, wholeDeskItem } from '../../desk/ui/actions';
import { crumpleItems } from '../../crumple/actions';
import { postItems } from '../../post/menu';
import { showCardShape } from '../cardShape/ops';
import { looksOlder } from '../version/older';
import { AiStatusDialog } from '../dialogs/AiStatusDialog';
import { useInterfaceLevel } from '../level/useInterfaceLevel';
import { LevelSwitch } from '../level/LevelSwitch';
import { useAppLookMenuItem } from '../craft/craftMenu';
import { openQuick } from '../../quick/entry';
import { QuickLink } from '../../quick/QuickLink';
import { T as QUICK_TEXT } from '../../quick/text';
import './menus.css';
import { motionMenuItems } from './motionItems';
import { useMotionSettings } from '../../fx/settings';
import { handsMenuItems } from './handsItems';
import { useHands } from '../../hands/settings';
import { catMenuItems } from './catItems';
import { BURN_TEXT, burnEdges, holdMatch } from '../../burn/session';
import { SPILL_TEXT, spillCocoa } from '../../spill/session';
import { useCat } from '../../cat/choice';
import { aliveMenuItems } from './aliveItems';
import { useAlive } from '../../alive/choice';
import { siblingMenuItems } from './siblingItems';
import { siblingPieces, useSibling } from '../../sibling/choice';
import { lookNow, toggleLook, useUpdates } from '../update/updates';

/** Top menus; `code` is the Alt+letter mnemonic (by key position, so it works on any layout). */
const MENUS = [
  { id: 'file', label: 'File', code: 'KeyF' },
  { id: 'edit', label: 'Edit', code: 'KeyE' },
  { id: 'style', label: 'Style', code: 'KeyS' },
  { id: 'ai', label: 'AI', code: 'KeyA' },
  { id: 'view', label: 'View', code: 'KeyV' },
  { id: 'help', label: 'Help', code: 'KeyH' },
] as const;

/** What stands in one menu. It asks the card, the view and the settings some thirty things: only for a menu that is on screen (OpenMenu). */
function useMenuItems(id: string, open: boolean): MenuItem[] {
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const undoLabel = useStore((s) => s.past[s.past.length - 1]?.label);
  const redoLabel = useStore((s) => s.future[0]?.label);
  const selCount = useStore((s) => s.selection.length);
  const layerCount = useStore((s) => s.project.layers.length);
  // the group items of the Edit menu read the card and the pick, and only while that menu is open (a drag never rebuilds them)
  const watching = id === 'edit' && open;
  const card = useStore((s) => (watching ? s.project : null));
  const picked = useStore((s) => (watching ? s.selection : null));
  const styleId = useStore((s) => s.project.styleId);
  const themeId = useStore((s) => s.ui.theme);
  const cutLines = useStore((s) => s.ui.showCutLines);
  const renderOn = useStore((s) => s.ui.renderOn);
  const behindView = useStore((s) => s.ui.behindView);
  const hasBehind = useStore((s) => s.project.layers.some(isBehind));
  const handCursors = useToolPrefs((s) => s.handCursors);
  const rendererWanted = useRenderMode((s) => s.wanted);
  const canOrbit = useRenderMode((s) => s.status.canOrbit);
  const tilted = useRenderMode((s) => !!s.orbit);
  const rendererProblems = useRenderMode((s) => s.problems);
  const desk = useStore((s) => s.project.desk);
  const opening = useStore((s) => s.project.opening);
  const motion = useMotionSettings();
  const hands = useHands();
  const cat = useCat();
  const alive = useAlive((s) => s.welcome);
  const siblingOn = useSibling((s) => s.on);
  const siblingMade = useStore((s) => siblingPieces(s.project).length);
  const { level } = useInterfaceLevel();
  const appLook = useAppLookMenuItem();
  const lookForNew = useUpdates((s) => s.look);
  // (only while the File menu is open: a drag never asks)
  const older = useStore((s) => id === 'file' && open && looksOlder(s.project));
  switch (id) {
    case 'file':
      return [
        { id: 'new', label: 'New card…', icon: 'file', accel: 'Ctrl+Alt+N', action: A.newProject },
        { id: 'quick', label: QUICK_TEXT.menu, icon: 'magic', action: () => void openQuick(), hint: QUICK_TEXT.menuHint },
        { id: 'newphoto', label: 'New card from my own photo…', icon: 'image', action: () => void startCardFromPhoto(), hint: 'A new card the shape of your photo, with the photo printed on it. You can crop it.' },
        { id: 'photoparts', label: 'Make a card from a photo…', icon: 'scissors', action: () => void startPhotoParts(), hint: 'The best parts of your photo are found for you, cut out and glued back on it. You choose how many' },
        { id: 'drawing', label: 'Turn a drawing into paper…', icon: 'scissors', action: () => void startDrawing(), hint: 'A photo or scan of a drawing becomes paper pieces on this card' },
        { id: 'open', label: 'My cards…', icon: 'open', accel: 'Ctrl+O', action: A.openProjectDialog, hint: 'All the cards you have saved, with pictures. Pick one to open it' },
        { id: 'sep1', label: '', separator: true },
        { id: 'save', label: 'Save', icon: 'save', accel: 'Ctrl+S', action: () => void A.save(), hint: 'Your own card, with everything: all photos, the mood board and the undo history' },
        { id: 'saveas', label: 'Save as…', icon: 'duplicate', accel: 'Ctrl+Shift+S', action: A.saveAs },
        ...(older ? [{ id: 'update', label: 'Update the card’s look…', icon: 'magic' as const, action: () => useStore.getState().openDialog('update-card'), hint: 'This card has an older look. See it before and after, then choose' }] : []),
        { id: 'sep2', label: '', separator: true },
        { id: 'download', label: 'Download my card file', icon: 'download', action: () => void A.downloadProject(), hint: 'Your own .gluesday file, to keep anywhere you like. It holds everything: all photos (also the ones you took off the card), the mood board and the undo history' },
        { id: 'give', label: 'A copy to give to somebody…', icon: 'export', action: A.giveCopy, hint: 'A .gluesday file with only the card as it is now: no undo history, no unused photos, no mood board' },
        { id: 'openfile', label: 'Open project file…', icon: 'upload', accel: 'Ctrl+Shift+O', action: () => void A.openProjectFromFile(), hint: 'Open a .gluesday (or older .xmascard) file from your computer' },
        { id: 'sep3', label: '', separator: true },
        { id: 'import', label: 'Import photos…', icon: 'image', accel: 'Ctrl+I', action: () => void A.importPhotos() },
        // there is no Add menu: Add sticker sits with the other things that bring something onto the card (same at every level)
        { id: 'sticker', label: 'Add sticker', icon: 'shape', action: () => void A.addSticker(), hint: 'A die-cut sticker with a white border (Add > Sticker)' },
        { id: 'snowflake', label: 'Fold a snowflake…', icon: 'scissors', action: () => openSnowflake(), hint: 'Fold a sheet, snip it with the scissors and open it out' },
        { id: 'show', label: 'Put on a show…', icon: 'theatre', action: () => useStore.getState().openDialog('show'), hint: 'A toy theatre in which the things on your card act a little play' },
        { id: 'export', label: 'Save or send…', icon: 'export', accel: 'Ctrl+E', action: A.exportImage, hint: 'A picture, a PDF or a film: to keep, send, post or print' },
        { id: 'print', label: 'Print…', icon: 'file', accel: 'Ctrl+P', action: A.print, hint: 'Print the card on your own printer: flat, folded, pop-up or as a cut-out kit' },
      ];
    case 'edit': {
      // (the labels are shown as the steps wrote them: "Undo Group 2 pieces", "Undo Hide group “Sleigh”": no lower-casing, which
      // would turn a quoted group name into something the person never typed)
      const g = card && picked ? groupMenuState(card, picked) : null;
      return [
        { id: 'undo', label: canUndo && undoLabel ? `Undo ${undoLabel}` : 'Undo', icon: 'undo', accel: 'Ctrl+Z', action: A.undo, disabled: !canUndo },
        { id: 'redo', label: canRedo && redoLabel ? `Redo ${redoLabel}` : 'Redo', icon: 'redo', accel: 'Ctrl+Y', action: A.redo, disabled: !canRedo },
        { id: 'sep1', label: '', separator: true },
        // (these keys are handled by the viewport shortcuts; the menu only labels them)
        { id: 'pastephoto', label: 'Paste photo from clipboard', icon: 'image', action: () => void A.pastePhotoFromClipboard(), hint: 'Copy a picture in any app, then paste it here (or press Ctrl+V on the card)' },
        { id: 'dup', label: 'Duplicate', icon: 'duplicate', accel: 'Ctrl+D', action: A.duplicateSelection, disabled: selCount === 0, hint: `Another one like it: ${DUPLICATE_HINT}` },
        { id: 'del', label: 'Delete', icon: 'trash', accel: 'Del', action: A.deleteSelection, disabled: selCount === 0 },
        { id: 'sep2', label: '', separator: true },
        // groups: Group and Ungroup always (greyed, with the reason), then what the pick can do with its group
        ...groupEditItems(g),
        { id: 'sep3', label: '', separator: true },
        { id: 'all', label: 'Select all', icon: 'select', accel: 'Ctrl+A', action: A.selectAll, disabled: layerCount === 0 },
        { id: 'none', label: 'Select none', icon: 'close', accel: 'Esc', action: A.selectNone, disabled: selCount === 0 },
        { id: 'sep-desk', label: '', separator: true },
        { id: 'arrange', label: 'Arrange the card', icon: 'select', action: () => void arrangeCard(), disabled: !card || !canArrange(card), hint: ARRANGE_HINT },
        { id: 'sep-fire', label: '', separator: true },
        { id: 'match', label: BURN_TEXT.match, action: holdMatch, hint: BURN_TEXT.matchHint },
        { id: 'burnedges', label: BURN_TEXT.edges, action: () => void burnEdges(), hint: BURN_TEXT.edgesHint },
        { id: 'cocoa', label: SPILL_TEXT.menu, action: spillCocoa, hint: SPILL_TEXT.hint },
        ...tidyItems({ desk }),
        { id: 'sep-fold', label: '', separator: true },
        ...foldItems({ opening }),
        ...crumpleItems({ crease: card?.crease }),
        ...postItems(),
        { id: 'sep4', label: '', separator: true },
        // the same choice as the status-bar chip (DOC-092); only the open menu reads the card
        { id: 'modeh', label: 'Moving a stuck piece: switch any time', heading: true },
        ...EDIT_MODES.map(
          (m): MenuItem => ({
            id: `mode-${m}`,
            label: capital(EDIT_MODE_NAME[m]),
            description: EDIT_MODE_TIP[m],
            compact: true,
            radio: true,
            checked: card ? cardMode(card, 'select', '').id === m : false,
            action: () => void requestEditMode(m),
          }),
        ),
      ];
    }
    case 'style':
      return [
        { id: 'h', label: 'Card style — switch any time', heading: true },
        ...STYLES.map(
          (s): MenuItem => ({
            id: `style-${s.id}`,
            label: s.name,
            description: s.description,
            checked: s.id === styleId,
            radio: true,
            swatches: s.palette,
            action: () => A.applyProjectStyle(s.id),
          }),
        ),
        { id: 'card-shape', label: 'Card shape…', icon: 'shape', action: showCardShape },
        { id: 'sep', label: '', separator: true },
        // the app's own look, inline (a submenu off a full-width row has nowhere good to open)
        { id: 'h2', label: 'App look (UI theme) — menus & panels only', heading: true },
        ...UI_THEMES.map(
          (t): MenuItem => ({
            id: `theme-${t.id}`,
            label: t.name,
            description: t.description,
            compact: true,
            checked: t.id === themeId,
            radio: true,
            swatches: [t.colors.panel, t.colors.accent, t.colors.accent2, t.colors.desk],
            action: () => A.setTheme(t.id),
          }),
        ),
      ];
    case 'ai':
      return [
        { id: 'cut', label: 'Cut out a photo…', icon: 'scissors', description: 'AI selection on the cutting mat', action: () => void A.cutOutPhoto() },
        { id: 'gen', label: 'Make a picture with AI…', icon: 'magic', description: 'Make a new picture with the local AI', action: () => void A.generateAsset() },
        { id: 'sep', label: '', separator: true },
        { id: 'status', label: 'AI server status', icon: 'gear', action: A.aiStatus },
      ];
    case 'view':
      // the Render view changes the picture most, so it comes first (as in the viewport's view controls)
      return [
        A.renderViewMenuItem(renderOn),
        { id: 'cutlines', label: 'Show cut lines', checked: cutLines, action: A.toggleCutLines },
        ...behindMenuItems(hasBehind, behindView),
        // Simple / All settings: the menu's door to the switch in this bar (checked follows it, accelerator M)
        A.levelMenuItem(level),
        A.handCursorsMenuItem(handCursors),
        appLook,
        ...motionMenuItems(motion),
        ...handsMenuItems(hands),
        { id: 'sepr', label: '', separator: true },
        ...A.rendererMenuItems({ wanted: rendererWanted, canOrbit, tilted, problems: rendererProblems }),
        { id: 'take-photo', label: 'Take a photo…', icon: 'camera', action: () => useStore.getState().openDialog('take-photo'), hint: 'Your card on its table, lit and photographed like a real one' },
        { id: 'sep', label: '', separator: true },
        { id: 'fit', label: 'Fit card', icon: 'fit', accel: 'Ctrl+0', action: A.zoomFit },
        wholeDeskItem({ desk }),
        { id: 'zin', label: 'Zoom in', icon: 'zoom-in', accel: 'Ctrl++', action: () => A.zoomBy(1.25) },
        { id: 'zout', label: 'Zoom out', icon: 'zoom-out', accel: 'Ctrl+−', action: () => A.zoomBy(0.8) },
        { id: 'z100', label: 'Actual pixels (100%)', icon: 'image', accel: 'Ctrl+1', action: A.zoomActual },
        { id: 'zprint', label: 'Print size', icon: 'file', action: A.zoomPrintSize, hint: 'About the size the card will be printed' },
        { id: 'sep-years', label: '', separator: true },
        { id: 'years', label: 'Your card in fifty years…', action: () => useStore.getState().openDialog('years'), hint: 'See how your card would age. The card itself is not changed.' },
        ...catMenuItems(cat),
        ...aliveMenuItems(alive),
        ...siblingMenuItems(siblingOn, siblingMade),
      ];
    case 'help':
      return [
        { id: 'refs', label: 'Reference library', icon: 'book', action: () => void A.openReferences(), description: 'Photos of real cuts, glue and paper' },
        { id: 'about', label: 'How to make a card…', icon: 'help', action: A.about },
        { id: 'sep', label: '', separator: true },
        { id: 'report', label: 'Send error report…', action: () => void A.sendReport(), description: 'Tell what went wrong, so it can be fixed' },
        { id: 'crashlog', label: 'Crash log…', icon: 'file', action: () => void A.crashLog(), description: 'What happened, so a crash can be fixed' },
        { id: 'raytest', label: 'Ray tracing speed test', action: A.rayTest, description: 'How fast this computer draws cards with real light' },
        { id: 'logfolder', label: 'Open log folder', icon: 'open', action: () => void A.openLogFolder(), hint: 'Shows the log files on this computer' },
        { id: 'sep-new', label: '', separator: true },
        { id: 'lookauto', label: 'Look for new versions', checked: lookForNew, action: toggleLook, hint: 'Once a day. Nothing about you or this computer is sent' },
        { id: 'looknow', label: 'Look now', action: () => void lookNow(), hint: 'Is there a newer Gluesday?' },
      ];
  }
  return [];
}

/**
 * A menu that is open, or on its way out. The entries are asked for here and not in the title above it: six closed menus asked two
 * hundred questions at every step of a drag, for nobody. (The keys of the entries do not come from here: A.handleAccelerator.)
 */
function OpenMenu(props: { id: string; label: string; open: boolean; closing: boolean; kb: boolean; onClose: () => void; onSideways: (d: -1 | 1) => void }) {
  const items = useMenuItems(props.id, props.open);
  return <NotepadMenu items={items} seed={props.id} onClose={props.onClose} autoFocus={props.kb} onSideways={props.onSideways} className="pk-dropdown" wide={props.id === 'style'} ariaLabel={props.label} closing={props.closing} />;
}

function TopMenu(props: { id: string; label: string; open: boolean; onOpen: (id: string | null, kb?: boolean) => void; kb: boolean; onSideways: (d: -1 | 1) => void }) {
  const { mounted, closing } = useExit(props.open);
  return (
    <div className={`pk-topmenu ${props.open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="pk-topmenu-btn"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={props.open}
        data-menu={props.id}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          // a menu opened with the mouse: no keyboard focus ring left on another menu title
          const a = document.activeElement as HTMLElement | null;
          if (a && a !== e.currentTarget && a.classList.contains('pk-topmenu-btn')) a.blur();
          props.onOpen(props.open ? null : props.id);
        }}
        onPointerEnter={() => props.onOpen(props.id, false /* only switches when a menu is already open */)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
            e.preventDefault();
            props.onOpen(props.id, true);
          } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            props.onSideways(e.key === 'ArrowRight' ? 1 : -1);
          }
        }}
      >
        <span className="pk-mn">{props.label[0]}</span>
        {props.label.slice(1)}
      </button>
      {/* UI-31/33: closing (Esc, outside click, an item chosen, switching to another menu) plays the exit; the item's action has already run */}
      {mounted && <OpenMenu id={props.id} label={props.label} open={props.open} closing={closing} kb={props.kb} onClose={() => props.onOpen(null)} onSideways={props.onSideways} />}
    </div>
  );
}

function ProjectName() {
  const name = useStore((s) => s.project.name);
  const dirty = useStore((s) => s.dirty);
  const savedName = useStore((s) => s.savedName);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);
  const commit = () => {
    const v = draft.trim();
    setEditing(false);
    if (v && v !== name) useStore.getState().updateProject((d) => void (d.name = v), { label: 'Rename card' });
  };
  return (
    <div className="pk-projname">
      {editing ? (
        <input
          ref={inputRef}
          className="pk-projname-input"
          value={draft}
          maxLength={80}
          aria-label="Card name"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              e.stopPropagation();
              setEditing(false);
            }
          }}
        />
      ) : (
        <button
          type="button"
          className="pk-projname-tag"
          title={`Click to rename${savedName ? `\nSaved as “${savedName}”` : '\nNot saved yet'}`}
          onClick={() => {
            setDraft(name);
            setEditing(true);
          }}
        >
          <span className="pk-projname-hole" aria-hidden />
          <span className="pk-projname-text">{name}</span>
        </button>
      )}
      {dirty ? (
        <span className="pk-unsaved" title="Unsaved changes — Ctrl+S to save">
          unsaved
        </span>
      ) : savedName ? (
        <span className="pk-saved" title={`Saved as “${savedName}”`}>
          saved
        </span>
      ) : null}
    </div>
  );
}

/** The two buttons on the right. Their own component: the bar is not drawn anew because there is something to undo. */
function UndoButtons() {
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  return (
    <>
      <IconButton icon="undo" label="Undo (Ctrl+Z)" size="sm" onClick={A.undo} disabled={!canUndo} />
      <IconButton icon="redo" label="Redo (Ctrl+Y)" size="sm" onClick={A.redo} disabled={!canRedo} />
    </>
  );
}

export function MenuBar() {
  const theme = useUiTheme();
  const openMenu = useMenuUi((s) => s.openMenu);
  const setOpenMenu = useMenuUi((s) => s.setOpenMenu);
  const local = useMenuUi((s) => s.local);
  const [kb, setKb] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  // accelerators
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      A.handleAccelerator(e);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // keyboard entry to the menus (as in desktop apps): F10 or tapping Alt alone opens File (again:
  // closes), Alt+F / E / S / A / V / H opens that menu. Mnemonics are underlined while Alt is held.
  const [altHeld, setAltHeld] = useState(false);
  useEffect(() => {
    let armed = false;
    // buttons held down: Alt pressed while dragging (e.g. to move a piece without snapping) must not open File
    const held = new Set<number>();
    const modal = () => useStore.getState().ui.dialog != null || useMenuUi.getState().local != null;
    const openKb = (id: string) => {
      const ui = useMenuUi.getState();
      setKb(true);
      ui.setOpenMenu(ui.openMenu === id ? null : id);
      if (ui.openMenu === id) (barRef.current?.querySelector(`[data-menu="${id}"]`) as HTMLElement | null)?.focus();
    };
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        if (held.size) {
          armed = false;
          return;
        }
        armed = !e.repeat && !e.ctrlKey && !e.shiftKey && !e.metaKey;
        if (!e.ctrlKey && !e.metaKey && !modal()) setAltHeld(true);
        return;
      }
      armed = false;
      if (e.defaultPrevented || modal() || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === 'F10' && !e.altKey) {
        e.preventDefault();
        openKb(useMenuUi.getState().openMenu ?? 'file');
        return;
      }
      if (e.altKey) {
        const m = MENUS.find((x) => x.code === e.code);
        if (m) {
          e.preventDefault();
          setAltHeld(false);
          openKb(m.id);
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return;
      setAltHeld(false);
      if (armed && !modal() && !held.size) {
        e.preventDefault();
        openKb(useMenuUi.getState().openMenu ?? 'file');
      }
      armed = false;
    };
    const cancel = () => {
      armed = false;
      setAltHeld(false);
    };
    const pDown = (e: PointerEvent) => {
      held.add(e.pointerId);
      cancel();
    };
    const pUp = (e: PointerEvent) => void held.delete(e.pointerId);
    const blur = () => {
      held.clear();
      cancel();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('pointerdown', pDown, true);
    window.addEventListener('pointerup', pUp, true);
    window.addEventListener('pointercancel', pUp, true);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('pointerdown', pDown, true);
      window.removeEventListener('pointerup', pUp, true);
      window.removeEventListener('pointercancel', pUp, true);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // close menus on outside click / blur
  useEffect(() => {
    if (!openMenu) return;
    const off = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setOpenMenu(null);
    };
    const blur = () => setOpenMenu(null);
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        (barRef.current?.querySelector(`[data-menu="${openMenu}"]`) as HTMLElement | null)?.focus();
      }
    };
    window.addEventListener('pointerdown', off, true);
    window.addEventListener('blur', blur);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', off, true);
      window.removeEventListener('blur', blur);
      window.removeEventListener('keydown', esc);
    };
  }, [openMenu, setOpenMenu]);

  const onOpen = (id: string | null, keyboard?: boolean) => {
    if (keyboard === false) {
      // hover: only switch between menus while one is open
      if (openMenu && id && id !== openMenu) setOpenMenu(id);
      return;
    }
    setKb(!!keyboard);
    setOpenMenu(id);
  };
  const sideways = (d: -1 | 1) => {
    const i = MENUS.findIndex((m) => m.id === openMenu);
    const next = MENUS[(i + d + MENUS.length) % MENUS.length].id;
    setKb(true);
    setOpenMenu(next);
    (barRef.current?.querySelector(`[data-menu="${next}"]`) as HTMLElement | null)?.focus();
  };

  return (
    <div className={`menubar pk-menubar ${altHeld ? 'show-mn' : ''}`} ref={barRef}>
      <PaperSheet seed="menubar-strip" edges={['straight', 'straight', 'torn', 'straight']} color={theme.colors.panel} amp={3} shadow />
      <div className="pk-logo" title={APP_NAME}>
        <CutoutTitle text={APP_NAME} seed={APP_LOGO_SEED} size={19} />
      </div>
      <nav className="pk-topmenus" role="menubar" aria-label="Main menu">
        {MENUS.map((m) => (
          <TopMenu key={m.id} id={m.id} label={m.label} open={openMenu === m.id} onOpen={onOpen} kb={kb} onSideways={sideways} />
        ))}
      </nav>
      <div className="pk-menubar-spacer" />
      <ProjectName />
      <div className="pk-quick">
        {/* Simple / All settings: always on screen, never squeezed (the card name gives way first) */}
        <LevelSwitch />
        <QuickLink />
        <UndoButtons />
        <IconButton icon="save" label="Save (Ctrl+S)" size="sm" onClick={() => void A.save()} />
        <IconButton icon="export" label="Save or send (Ctrl+E)" size="sm" onClick={A.exportImage} />
      </div>
      {local === 'ai-status' && createPortal(<AiStatusDialog />, document.body)}
    </div>
  );
}
