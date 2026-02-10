const fs = require('fs');
const path = require('path');
const { dialog, shell } = require('electron');

const BUILTIN_SKILLS_DIR = path.join(__dirname, '..', 'src', 'skills');

function listSkills(workspacePath) {
  const workspaceSkillsDir = path.join(workspacePath, 'skills');
  const builtin = readSkillsFromDir(BUILTIN_SKILLS_DIR, 'builtin');
  const workspace = readSkillsFromDir(workspaceSkillsDir, 'workspace');

  const installedSet = new Set(workspace.map((skill) => skill.name));
  const builtinWithInstalled = builtin.map((skill) => ({
    ...skill,
    installed: installedSet.has(skill.name)
  }));

  return { builtin: builtinWithInstalled, workspace };
}

function readSkillsFromDir(dirPath, source) {
  if (!fs.existsSync(dirPath)) return [];
  const result = [];
  const entries = fs.readdirSync(dirPath);
  for (const entry of entries) {
    const skillDir = path.join(dirPath, entry);
    const skillFile = path.join(skillDir, 'SKILL.md');
    if (fs.existsSync(skillFile)) {
      const meta = parseFrontmatter(fs.readFileSync(skillFile, 'utf-8'));
      result.push({
        name: entry,
        description: meta.description || entry,
        path: skillFile,
        source
      });
    }
  }
  return result;
}

function parseFrontmatter(content) {
  if (!content.startsWith('---')) return {};
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};
  const metadata = {};
  for (const line of match[1].split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
    metadata[key] = value;
  }
  return metadata;
}

function ensureWorkspaceSkillsDir(workspacePath) {
  const target = path.join(workspacePath, 'skills');
  fs.mkdirSync(target, { recursive: true });
  return target;
}

function installBuiltinSkill(workspacePath, name, overwrite = false) {
  const sourceDir = path.join(BUILTIN_SKILLS_DIR, name);
  if (!fs.existsSync(sourceDir)) {
    return { ok: false, error: 'Builtin skill not found' };
  }

  const targetDir = path.join(ensureWorkspaceSkillsDir(workspacePath), name);
  if (fs.existsSync(targetDir)) {
    if (!overwrite) {
      return { ok: false, error: 'Skill already exists in workspace' };
    }
    fs.rmSync(targetDir, { recursive: true, force: true });
  }

  fs.cpSync(sourceDir, targetDir, { recursive: true });
  return { ok: true };
}

async function importSkill(workspacePath) {
  const result = await dialog.showOpenDialog({
    title: '导入 Skills',
    properties: ['openFile', 'openDirectory'],
    filters: [{ name: 'Markdown', extensions: ['md'] }]
  });

  if (result.canceled || !result.filePaths.length) {
    return { ok: false, error: 'canceled' };
  }

  const selected = result.filePaths[0];
  const stats = fs.statSync(selected);
  const workspaceSkillsDir = ensureWorkspaceSkillsDir(workspacePath);

  if (stats.isDirectory()) {
    const name = path.basename(selected);
    const targetDir = path.join(workspaceSkillsDir, name);
    if (fs.existsSync(targetDir)) {
      return { ok: false, error: 'Skill already exists in workspace' };
    }
    fs.cpSync(selected, targetDir, { recursive: true });
    return { ok: true, name };
  }

  if (path.basename(selected).toLowerCase() !== 'skill.md') {
    return { ok: false, error: '请选择 SKILL.md 或技能文件夹' };
  }

  const name = path.basename(path.dirname(selected));
  const targetDir = path.join(workspaceSkillsDir, name);
  if (fs.existsSync(targetDir)) {
    return { ok: false, error: 'Skill already exists in workspace' };
  }
  fs.mkdirSync(targetDir, { recursive: true });
  fs.copyFileSync(selected, path.join(targetDir, 'SKILL.md'));
  return { ok: true, name };
}

function openWorkspaceSkills(workspacePath) {
  const target = ensureWorkspaceSkillsDir(workspacePath);
  shell.openPath(target);
  return target;
}

module.exports = {
  listSkills,
  installBuiltinSkill,
  importSkill,
  openWorkspaceSkills
};
