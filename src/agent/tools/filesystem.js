const fs = require('fs');
const path = require('path');
const { Tool } = require('./base');

class ReadFileTool extends Tool {
  constructor({ workspace }) {
    super();
    this.workspace = workspace;
  }
  get name() {
    return 'read_file';
  }

  get description() {
    return 'Read the contents of a file at the given path.';
  }

  get parameters() {
    return {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'The file path to read' }
      },
      required: ['path']
    };
  }

  async execute({ path: filePath }) {
    try {
      const resolvedResult = resolveWorkspacePath(filePath, this.workspace);
      if (resolvedResult.error) return resolvedResult.error;
      const resolved = resolvedResult.path;
      if (!fs.existsSync(resolved)) return `Error: File not found: ${filePath}`;
      if (!fs.statSync(resolved).isFile()) return `Error: Not a file: ${filePath}`;
      return fs.readFileSync(resolved, 'utf-8');
    } catch (error) {
      if (error.code === 'EACCES') return `Error: Permission denied: ${filePath}`;
      return `Error reading file: ${error}`;
    }
  }
}

class WriteFileTool extends Tool {
  constructor({ workspace }) {
    super();
    this.workspace = workspace;
  }
  get name() {
    return 'write_file';
  }

  get description() {
    return 'Write content to a file at the given path. Creates parent directories if needed.';
  }

  get parameters() {
    return {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'The file path to write to' },
        content: { type: 'string', description: 'The content to write' }
      },
      required: ['path', 'content']
    };
  }

  async execute({ path: filePath, content }) {
    try {
      const resolvedResult = resolveWorkspacePath(filePath, this.workspace);
      if (resolvedResult.error) return resolvedResult.error;
      const resolved = resolvedResult.path;
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      fs.writeFileSync(resolved, content, 'utf-8');
      return `Successfully wrote ${content.length} bytes to ${filePath}`;
    } catch (error) {
      if (error.code === 'EACCES') return `Error: Permission denied: ${filePath}`;
      return `Error writing file: ${error}`;
    }
  }
}

class EditFileTool extends Tool {
  constructor({ workspace }) {
    super();
    this.workspace = workspace;
  }
  get name() {
    return 'edit_file';
  }

  get description() {
    return 'Edit a file by replacing old_text with new_text. The old_text must exist exactly in the file.';
  }

  get parameters() {
    return {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'The file path to edit' },
        old_text: { type: 'string', description: 'The exact text to find and replace' },
        new_text: { type: 'string', description: 'The text to replace with' }
      },
      required: ['path', 'old_text', 'new_text']
    };
  }

  async execute({ path: filePath, old_text, new_text }) {
    try {
      const resolvedResult = resolveWorkspacePath(filePath, this.workspace);
      if (resolvedResult.error) return resolvedResult.error;
      const resolved = resolvedResult.path;
      if (!fs.existsSync(resolved)) return `Error: File not found: ${filePath}`;

      const content = fs.readFileSync(resolved, 'utf-8');
      if (!content.includes(old_text)) {
        return 'Error: old_text not found in file. Make sure it matches exactly.';
      }

      const count = content.split(old_text).length - 1;
      if (count > 1) {
        return `Warning: old_text appears ${count} times. Please provide more context to make it unique.`;
      }

      const updated = content.replace(old_text, new_text);
      fs.writeFileSync(resolved, updated, 'utf-8');
      return `Successfully edited ${filePath}`;
    } catch (error) {
      if (error.code === 'EACCES') return `Error: Permission denied: ${filePath}`;
      return `Error editing file: ${error}`;
    }
  }
}

class ListDirTool extends Tool {
  constructor({ workspace }) {
    super();
    this.workspace = workspace;
  }
  get name() {
    return 'list_dir';
  }

  get description() {
    return 'List the contents of a directory.';
  }

  get parameters() {
    return {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'The directory path to list' }
      },
      required: ['path']
    };
  }

  async execute({ path: dirPath }) {
    try {
      const resolvedResult = resolveWorkspacePath(dirPath, this.workspace);
      if (resolvedResult.error) return resolvedResult.error;
      const resolved = resolvedResult.path;
      if (!fs.existsSync(resolved)) return `Error: Directory not found: ${dirPath}`;
      if (!fs.statSync(resolved).isDirectory()) return `Error: Not a directory: ${dirPath}`;

      const items = fs.readdirSync(resolved).sort();
      if (!items.length) return `Directory ${dirPath} is empty`;

      return items
        .map((name) => {
          const full = path.join(resolved, name);
          const prefix = fs.statSync(full).isDirectory() ? '📁 ' : '📄 ';
          return `${prefix}${name}`;
        })
        .join('\n');
    } catch (error) {
      if (error.code === 'EACCES') return `Error: Permission denied: ${dirPath}`;
      return `Error listing directory: ${error}`;
    }
  }
}

function resolvePath(filePath) {
  if (!filePath) return filePath;
  if (filePath.startsWith('~')) {
    const home = process.env.HOME || process.env.USERPROFILE;
    return path.join(home, filePath.slice(1));
  }
  return path.resolve(filePath);
}

function resolveWorkspacePath(filePath, workspaceRoot) {
  if (!workspaceRoot) {
    return { error: 'Error: Workspace not configured.' };
  }
  if (!filePath) {
    return { error: 'Error: Path is required.' };
  }

  const workspaceReal = safeRealpath(workspaceRoot) || path.resolve(workspaceRoot);
  const resolved = resolvePath(filePath);

  const existingParent = findExistingParent(resolved);
  if (existingParent) {
    const parentReal = safeRealpath(existingParent) || existingParent;
    if (!isWithin(parentReal, workspaceReal)) {
      return { error: 'Error: Path is outside workspace.' };
    }
  } else if (!isWithin(resolved, workspaceReal)) {
    return { error: 'Error: Path is outside workspace.' };
  }

  if (!isWithin(resolved, workspaceReal)) {
    return { error: 'Error: Path is outside workspace.' };
  }

  return { path: resolved };
}

function safeRealpath(value) {
  try {
    if (fs.existsSync(value)) return fs.realpathSync(value);
  } catch (_error) {
    return null;
  }
  return null;
}

function findExistingParent(resolvedPath) {
  let current = resolvedPath;
  while (true) {
    if (fs.existsSync(current)) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function isWithin(target, root) {
  if (!target || !root) return false;
  return target === root || target.startsWith(`${root}${path.sep}`);
}

module.exports = {
  ReadFileTool,
  WriteFileTool,
  EditFileTool,
  ListDirTool
};
