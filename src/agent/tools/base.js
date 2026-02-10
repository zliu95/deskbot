class Tool {
  get name() {
    throw new Error('Tool.name not implemented');
  }

  get description() {
    throw new Error('Tool.description not implemented');
  }

  get parameters() {
    throw new Error('Tool.parameters not implemented');
  }

  async execute() {
    throw new Error('Tool.execute not implemented');
  }

  toSchema() {
    return {
      type: 'function',
      function: {
        name: this.name,
        description: this.description,
        parameters: this.parameters
      }
    };
  }
}

module.exports = {
  Tool
};
