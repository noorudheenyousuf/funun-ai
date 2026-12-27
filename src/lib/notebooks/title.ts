/** Names a notebook gets before anyone names it; the first source's name replaces them. */
const DEFAULT_TITLES = ['New notebook', 'New Research Notebook', 'Research Notebook'];

export const isDefaultTitle = (title: string) => DEFAULT_TITLES.includes(title.trim());
