/** UI themes (the app chrome, not the card). OWNER: UI theme agent. */
export interface UiTheme {
  id: string;
  name: string;
  description: string;
}

export const UI_THEMES: UiTheme[] = [
  { id: 'kraft', name: 'Kraft & Tape', description: 'Brown kraft paper panels held on with masking tape.' },
  { id: 'construction', name: 'Construction Paper', description: 'Bright kid-craft construction paper and glue.' },
  { id: 'newsprint', name: 'Newsprint Zine', description: 'Black and white newspaper clippings, ransom headings.' },
  { id: 'holiday', name: 'Holiday Craft', description: 'Red, green and cream card with deckle edges and gold.' },
  { id: 'midnight', name: 'Midnight Felt', description: 'Dark navy paper with white pencil and silver tape (dark mode).' },
];
