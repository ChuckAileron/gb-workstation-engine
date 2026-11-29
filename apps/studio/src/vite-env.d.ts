/// <reference types="vite/client" />

interface RecentProject {
  path: string;
  name: string;
  target: 'gb' | 'gbc';
  lastOpenedAt: number;
}

interface ImportedFontAsset {
  id: string;
  name: string;
  source: string;
  image: string;
  definition: string;
  tiles: string;
  mapping: Record<string, number>;
}

interface FontCreditEntry {
  id: string;
  source: string;
  section: string;
  text: string;
}

interface Window {
  gbfwStudio: {
    selectFolder(): Promise<string | null>;
    createProject(options: { name: string; target: 'gb' | 'gbc'; parentDirectory: string }): Promise<{ path: string; name: string; target: 'gb' | 'gbc' }>;
    openProject(): Promise<{ path: string; name: string; target: 'gb' | 'gbc'; elements: Array<{ id: string; toolId: string; title: string; category: string; settings: Record<string, string | number | boolean> }> } | null>;
    listRecentProjects(): Promise<RecentProject[]>;
    openRecentProject(projectPath: string): Promise<{ path: string; name: string; target: 'gb' | 'gbc'; elements: Array<{ id: string; toolId: string; title: string; category: string; settings: Record<string, string | number | boolean> }> }>;
    removeRecentProject(projectPath: string): Promise<{ removed: boolean }>;
    saveDesign(options: { projectPath: string; design: { version: number; project: string; target: 'gb' | 'gbc'; elements: Array<{ id: string; toolId: string; title: string; category: string; settings: Record<string, string | number | boolean> }> } }): Promise<{ saved: boolean }>;
    importFontZip(options: { projectPath: string; fileName: string; data: Uint8Array }): Promise<{ packageName: string; fonts: ImportedFontAsset[]; credits: FontCreditEntry[]; readmeName: string }>;
    buildPreview(options: { projectPath: string; spriteAssets: Array<{ id: string; className: string; name: string; width: number; height: number; pixels: number[]; colors: string[] }> }): Promise<{ romName: string; romBase64: string; romPath: string }>;
  };
}
