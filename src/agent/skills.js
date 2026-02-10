const fs = require('fs');
const path = require('path');
const os = require('os');

const BUILTIN_SKILLS_DIR = path.resolve(__dirname, '..', 'skills');

class SkillsLoader {
  constructor(workspace, builtinSkillsDir = BUILTIN_SKILLS_DIR) {
    this.workspace = workspace;
    this.workspaceSkills = path.join(workspace, 'skills');
    this.builtinSkills = builtinSkillsDir;
  }

  listSkills({ includeBuiltin = false, filterUnavailable = true } = {}) {
    let skills = this.listWorkspaceSkills(false);
    if (includeBuiltin) {
      const builtin = this.listBuiltinSkills(false);
      const seen = new Set(skills.map((skill) => skill.name));
      for (const skill of builtin) {
        if (!seen.has(skill.name)) skills.push(skill);
      }
    }

    if (!filterUnavailable) return skills;
    return skills.filter((skill) => this.checkRequirements(this.getSkillMeta(skill.name)));
  }

  listWorkspaceSkills(filterUnavailable = true) {
    const skills = [];
    if (fs.existsSync(this.workspaceSkills)) {
      for (const name of fs.readdirSync(this.workspaceSkills)) {
        const skillDir = path.join(this.workspaceSkills, name);
        const skillFile = path.join(skillDir, 'SKILL.md');
        if (fs.existsSync(skillFile)) {
          skills.push({ name, path: skillFile, source: 'workspace' });
        }
      }
    }
    if (!filterUnavailable) return skills;
    return skills.filter((skill) => this.checkRequirements(this.getSkillMeta(skill.name)));
  }

  listBuiltinSkills(filterUnavailable = true) {
    const skills = [];
    if (this.builtinSkills && fs.existsSync(this.builtinSkills)) {
      for (const name of fs.readdirSync(this.builtinSkills)) {
        const skillDir = path.join(this.builtinSkills, name);
        const skillFile = path.join(skillDir, 'SKILL.md');
        if (fs.existsSync(skillFile)) {
          skills.push({ name, path: skillFile, source: 'builtin' });
        }
      }
    }
    if (!filterUnavailable) return skills;
    return skills.filter((skill) => this.checkRequirements(this.getSkillMeta(skill.name)));
  }

  loadSkill(name) {
    const workspaceSkill = path.join(this.workspaceSkills, name, 'SKILL.md');
    if (fs.existsSync(workspaceSkill)) {
      return fs.readFileSync(workspaceSkill, 'utf-8');
    }

    if (this.builtinSkills) {
      const builtinSkill = path.join(this.builtinSkills, name, 'SKILL.md');
      if (fs.existsSync(builtinSkill)) {
        return fs.readFileSync(builtinSkill, 'utf-8');
      }
    }

    return null;
  }

  loadSkillsForContext(skillNames) {
    const parts = [];
    for (const name of skillNames) {
      const content = this.loadSkill(name);
      if (content) {
        parts.push(`### Skill: ${name}\n\n${this.stripFrontmatter(content)}`);
      }
    }
    return parts.length ? parts.join('\n\n---\n\n') : '';
  }

  buildSkillsSummary() {
    const allSkills = this.listSkills({ includeBuiltin: false, filterUnavailable: false });
    if (!allSkills.length) return '';

    const escapeXml = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const lines = ['<skills>'];
    for (const skill of allSkills) {
      const name = escapeXml(skill.name);
      const desc = escapeXml(this.getSkillDescription(skill.name));
      const meta = this.getSkillMeta(skill.name);
      const available = this.checkRequirements(meta);

      lines.push(`  <skill available="${available}">`);
      lines.push(`    <name>${name}</name>`);
      lines.push(`    <description>${desc}</description>`);
      lines.push(`    <location>${skill.path}</location>`);

      if (!available) {
        const missing = this.getMissingRequirements(meta);
        if (missing) {
          lines.push(`    <requires>${escapeXml(missing)}</requires>`);
        }
      }

      lines.push('  </skill>');
    }
    lines.push('</skills>');
    return lines.join('\n');
  }

  getMissingRequirements(meta) {
    const missing = [];
    const requires = meta.requires || {};
    for (const bin of requires.bins || []) {
      if (!this.which(bin)) missing.push(`CLI: ${bin}`);
    }
    for (const env of requires.env || []) {
      if (!process.env[env]) missing.push(`ENV: ${env}`);
    }
    return missing.join(', ');
  }

  getSkillDescription(name) {
    const meta = this.getSkillMetadata(name);
    return (meta && meta.description) || name;
  }

  stripFrontmatter(content) {
    if (!content.startsWith('---')) return content.trim();
    const match = content.match(/^---\n[\s\S]*?\n---\n?/);
    if (match) {
      return content.slice(match[0].length).trim();
    }
    return content.trim();
  }

  parseNanobotMetadata(raw) {
    try {
      const data = JSON.parse(raw);
      return data && typeof data === 'object' ? data.nanobot || {} : {};
    } catch (_error) {
      return {};
    }
  }

  checkRequirements(meta) {
    const requires = meta.requires || {};
    for (const bin of requires.bins || []) {
      if (!this.which(bin)) return false;
    }
    for (const env of requires.env || []) {
      if (!process.env[env]) return false;
    }
    return true;
  }

  getSkillMeta(name) {
    const meta = this.getSkillMetadata(name) || {};
    return this.parseNanobotMetadata(meta.metadata || '{}');
  }

  getAlwaysSkills() {
    const result = [];
    for (const skill of this.listSkills({ includeBuiltin: false, filterUnavailable: true })) {
      const meta = this.getSkillMetadata(skill.name) || {};
      const skillMeta = this.parseNanobotMetadata(meta.metadata || '{}');
      if (skillMeta.always || meta.always) {
        result.push(skill.name);
      }
    }
    return result;
  }

  getSkillMetadata(name) {
    const content = this.loadSkill(name);
    if (!content || !content.startsWith('---')) return null;

    const match = content.match(/^---\n([\s\S]*?)\n---/);
    if (!match) return null;

    const metadata = {};
    const lines = match[1].split('\n');
    for (const line of lines) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
      metadata[key] = value;
    }
    return metadata;
  }

  which(bin) {
    const paths = (process.env.PATH || '').split(path.delimiter);
    for (const p of paths) {
      const target = path.join(p, bin);
      if (fs.existsSync(target)) return target;
      if (process.platform === 'win32' && fs.existsSync(`${target}.exe`)) return `${target}.exe`;
    }
    return null;
  }
}

module.exports = {
  SkillsLoader
};
