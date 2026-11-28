/// <reference types="vite/client" />

interface Window {
  gbfwStudio: {
    selectFolder(): Promise<string | null>;
    createProject(options: { name: string; target: 'gb' | 'gbc'; parentDirectory: string }): Promise<{ path: string; name: string; target: 'gb' | 'gbc' }>;
    openProject(): Promise<{ path: string; name: string; target: 'gb' | 'gbc'; elements: Array<{ id: string; toolId: string; title: string; category: string; settings: Record<string, string | number | boolean> }> } | null>;
    saveDesign(options: { projectPath: string; design: { version: number; project: string; target: 'gb' | 'gbc'; elements: Array<{ id: string; toolId: string; title: string; category: string; settings: Record<string, string | number | boolean> }> } }): Promise<{ saved: boolean }>;
    buildPreview(options: { projectPath: string; spriteAssets: Array<{ id: string; className: string; name: string; width: number; height: number; pixels: number[]; colors: string[] }> }): Promise<{ romName: string; romBase64: string; romPath: string }>;
  };
}
