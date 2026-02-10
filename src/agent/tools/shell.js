const { exec } = require('child_process');
const { Tool } = require('./base');

class ExecTool extends Tool {
  constructor({ timeout = 60, workingDir = null } = {}) {
    super();
    this.timeout = timeout * 1000;
    this.workingDir = workingDir;
  }

  get name() {
    return 'exec';
  }

  get description() {
    return 'Execute a shell command and return its output. Use with caution.';
  }

  get parameters() {
    return {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'The shell command to execute' },
        working_dir: { type: 'string', description: 'Optional working directory for the command' }
      },
      required: ['command']
    };
  }

  async execute({ command, working_dir }) {
    const cwd = working_dir || this.workingDir || process.cwd();

    return new Promise((resolve) => {
      const child = exec(command, { cwd, timeout: this.timeout, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
        const parts = [];
        if (stdout) parts.push(stdout.toString());
        if (stderr) parts.push(`STDERR:\n${stderr.toString()}`);
        if (error && error.code) {
          parts.push(`\nExit code: ${error.code}`);
        }

        let output = parts.length ? parts.join('\n') : '(no output)';
        const maxLen = 10000;
        if (output.length > maxLen) {
          output = `${output.slice(0, maxLen)}\n... (truncated, ${output.length - maxLen} more chars)`;
        }
        resolve(output);
      });

      if (!child) resolve('Error executing command');
    });
  }
}

module.exports = {
  ExecTool
};
