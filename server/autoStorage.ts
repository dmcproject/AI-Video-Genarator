import fs from 'fs';
import path from 'path';
import type { AutoProductionProject } from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTO_DIR = path.resolve(DATA_DIR, 'auto-projects');
const AUTO_STORE_FILE = path.resolve(DATA_DIR, 'auto-projects.json');

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const SAFE_ASSET_PATTERN = /^[a-zA-Z0-9._-]{3,80}$/;

function ensureAutoDirs(projectId?: string): string {
  fs.mkdirSync(AUTO_DIR, { recursive: true });
  if (!projectId) return AUTO_DIR;
  if (!SAFE_ID_PATTERN.test(projectId)) {
    throw new Error('Invalid project identifier.');
  }
  const projDir = path.resolve(AUTO_DIR, projectId);
  if (!projDir.startsWith(AUTO_DIR + path.sep)) {
    throw new Error('Invalid project directory path.');
  }
  fs.mkdirSync(projDir, { recursive: true });
  fs.mkdirSync(path.resolve(projDir, 'work'), { recursive: true });
  return projDir;
}

export function isValidAutoId(id: string): boolean {
  return SAFE_ID_PATTERN.test(id);
}

export function isValidAssetName(name: string): boolean {
  return SAFE_ASSET_PATTERN.test(name) && !name.includes('..');
}

export function getProjectDir(projectId: string): string {
  return ensureAutoDirs(projectId);
}

export function getProjectAssetPath(projectId: string, filename: string): string {
  if (!isValidAssetName(filename)) {
    throw new Error('Invalid asset filename.');
  }
  const projDir = ensureAutoDirs(projectId);
  const resolved = path.resolve(projDir, filename);
  if (!resolved.startsWith(projDir + path.sep)) {
    throw new Error('Asset path escaped project directory.');
  }
  return resolved;
}

export function getProjectWorkPath(projectId: string, filename: string): string {
  if (!isValidAssetName(filename)) {
    throw new Error('Invalid work filename.');
  }
  const projDir = ensureAutoDirs(projectId);
  const workDir = path.resolve(projDir, 'work');
  const resolved = path.resolve(workDir, filename);
  if (!resolved.startsWith(workDir + path.sep)) {
    throw new Error('Work path escaped work directory.');
  }
  return resolved;
}

export function saveProjectAssetBuffer(
  projectId: string,
  filename: string,
  buffer: Buffer
): string {
  const filePath = getProjectAssetPath(projectId, filename);
  fs.writeFileSync(filePath, buffer);
  return `/api/auto-projects/${projectId}/assets/${filename}`;
}

export function readAllAutoProjects(): AutoProductionProject[] {
  ensureAutoDirs();
  if (!fs.existsSync(AUTO_STORE_FILE)) return [];
  try {
    const raw = fs.readFileSync(AUTO_STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as AutoProductionProject[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeAllAutoProjects(projects: AutoProductionProject[]): void {
  ensureAutoDirs();
  const tmp = `${AUTO_STORE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(projects.slice(0, 100), null, 2), 'utf-8');
  fs.renameSync(tmp, AUTO_STORE_FILE);
}

export function listAutoProjectsForUser(
  ownerId: string,
  includeAll = false
): AutoProductionProject[] {
  return readAllAutoProjects()
    .filter((p) => includeAll || p.ownerId === ownerId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export function getAutoProjectById(projectId: string): AutoProductionProject | undefined {
  if (!isValidAutoId(projectId)) return undefined;
  return readAllAutoProjects().find((p) => p.id === projectId);
}

export function upsertAutoProject(project: AutoProductionProject): void {
  const list = readAllAutoProjects();
  const next = [project, ...list.filter((p) => p.id !== project.id)];
  writeAllAutoProjects(next);
}

export function deleteAutoProjectStorage(projectId: string): boolean {
  if (!isValidAutoId(projectId)) return false;
  const list = readAllAutoProjects();
  const existed = list.some((p) => p.id === projectId);
  writeAllAutoProjects(list.filter((p) => p.id !== projectId));

  try {
    const projDir = path.resolve(AUTO_DIR, projectId);
    if (projDir.startsWith(AUTO_DIR + path.sep) && fs.existsSync(projDir)) {
      fs.rmSync(projDir, { recursive: true, force: true });
    }
  } catch {
    // non-fatal cleanup error
  }
  return existed;
}
