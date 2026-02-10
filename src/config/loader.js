const fs = require('fs');
const path = require('path');
const { createDefaultConfig } = require('./schema');

function getConfigPath() {
  const home = process.env.HOME || process.env.USERPROFILE;
  return path.join(home, '.nanobot', 'config.json');
}

function loadConfig(configPath = getConfigPath()) {
  if (!fs.existsSync(configPath)) {
    return createDefaultConfig();
  }

  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const data = JSON.parse(raw);
    return mergeDefaults(createDefaultConfig(), data || {});
  } catch (error) {
    console.warn(`Warning: Failed to load config from ${configPath}: ${error}`);
    return createDefaultConfig();
  }
}

function saveConfig(config, configPath = getConfigPath()) {
  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
}

function mergeDefaults(defaults, overrides) {
  if (!isObject(defaults)) return overrides;
  const result = { ...defaults };
  for (const key of Object.keys(overrides || {})) {
    const value = overrides[key];
    if (isObject(value) && isObject(defaults[key])) {
      result[key] = mergeDefaults(defaults[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

module.exports = {
  getConfigPath,
  loadConfig,
  saveConfig
};
