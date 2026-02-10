#!/usr/bin/env node
const { createCli } = require('./src/cli/commands');

const program = createCli();
program.parse(process.argv);
