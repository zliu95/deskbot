class ToolRegistry {
  constructor() {
    this.tools = new Map();
  }

  register(tool) {
    this.tools.set(tool.name, tool);
  }

  unregister(name) {
    this.tools.delete(name);
  }

  get(name) {
    return this.tools.get(name) || null;
  }

  has(name) {
    return this.tools.has(name);
  }

  getDefinitions() {
    return Array.from(this.tools.values()).map((tool) => tool.toSchema());
  }

  async execute(name, params) {
    const tool = this.tools.get(name);
    if (!tool) return `Error: Tool '${name}' not found`;
    try {
      return await tool.execute(params || {});
    } catch (error) {
      return `Error executing ${name}: ${error}`;
    }
  }

  get toolNames() {
    return Array.from(this.tools.keys());
  }
}

module.exports = {
  ToolRegistry
};
