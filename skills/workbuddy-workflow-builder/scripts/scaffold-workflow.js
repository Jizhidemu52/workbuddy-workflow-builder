'use strict';

const fs = require('node:fs');
const path = require('node:path');

const TEMPLATE_DIR = path.resolve(__dirname, '../assets/templates');
const COMPONENTS = ['skill', 'command', 'hook', 'agent', 'mcp'];
const TOKEN_VALUES = ['NAME', 'DISPLAY_NAME', 'DESCRIPTION', 'VERSION'];
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

const TEMPLATES = {
  plugin: 'plugin.json.tpl',
  skill: 'skill.md.tpl',
  command: 'command.md.tpl',
  agent: 'agent.md.tpl',
  hook: 'hooks.json.tpl',
  mcp: 'mcp.json.tpl',
  marketplace: 'marketplace.json.tpl',
};

function validateName(name) {
  if (typeof name !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) {
    throw new Error('Invalid name: use lowercase kebab-case ASCII letters or digits (1-64 characters).');
  }
  return name;
}

function assertInside(outputDir, target, label) {
  const relative = path.relative(outputDir, target);
  if (relative === '' || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error(`${label} must be inside outputDir.`);
  }
  return target;
}

function assertDirectChild(outputDir, target, label) {
  assertInside(outputDir, target, label);
  if (path.dirname(target) !== outputDir) throw new Error(`${label} must be a direct child of outputDir.`);
}

function normalizeOptions(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('Options must be an object.');
  const name = validateName(options.name);
  const displayName = options.displayName === undefined ? name : options.displayName;
  const description = options.description;
  const version = options.version === undefined ? '1.0.0' : options.version;
  if (typeof displayName !== 'string' || displayName.trim() === '') throw new Error('displayName must be a nonempty string.');
  if (typeof description !== 'string' || description.trim() === '') throw new Error('description must be a nonempty string.');
  if (typeof version !== 'string' || !SEMVER.test(version)) throw new Error('version must be strict semver.');
  if (!Array.isArray(options.components) || options.components.length === 0) throw new Error('components must be a nonempty array.');
  if (new Set(options.components).size !== options.components.length || options.components.some((item) => !COMPONENTS.includes(item))) {
    throw new Error('components must be unique values from skill, command, hook, agent, mcp.');
  }
  if (typeof options.outputDir !== 'string' || !path.isAbsolute(options.outputDir)) throw new Error('outputDir must be an absolute path.');
  const outputDir = path.resolve(options.outputDir);
  const components = COMPONENTS.filter((component) => options.components.includes(component));
  if (components.includes('skill') && components.includes('command')) {
    throw new Error('Select only one public entry: skill or command.');
  }
  const pluginDir = assertInside(outputDir, path.resolve(outputDir, name), 'plugin destination');
  const marketplaceDir = assertInside(outputDir, path.resolve(outputDir, `${name}-marketplace`), 'Marketplace destination');
  assertDirectChild(outputDir, pluginDir, 'plugin destination');
  assertDirectChild(outputDir, marketplaceDir, 'Marketplace destination');
  return { name, displayName, description, version, components, outputDir, pluginDir, marketplaceDir };
}

function readTemplates() {
  const rendered = {};
  for (const [key, file] of Object.entries(TEMPLATES)) {
    const templatePath = path.join(TEMPLATE_DIR, file);
    if (!fs.existsSync(templatePath)) throw new Error(`Required template is missing: ${file}`);
    rendered[key] = fs.readFileSync(templatePath, 'utf8');
  }
  return rendered;
}

function renderAndValidateTemplates(templates, options) {
  const rendered = {};
  for (const key of ['plugin', 'hook', 'mcp', 'marketplace']) rendered[key] = renderJson(templates[key], options);
  for (const key of ['skill', 'command', 'agent']) rendered[key] = renderMarkdown(templates[key], options);
  for (const key of ['plugin', 'hook', 'mcp', 'marketplace']) {
    try {
      JSON.parse(rendered[key]);
    } catch (error) {
      throw new Error(`Invalid ${TEMPLATES[key]} after rendering: ${error.message}`);
    }
  }
  return rendered;
}

function assertDestinationAvailable(destination, label) {
  let stat;
  try {
    stat = fs.lstatSync(destination);
  } catch (error) {
    if (error && error.code === 'ENOENT') return;
    throw error;
  }
  if (stat.isSymbolicLink()) throw new Error(`${label} already exists as a link and is not safe to use.`);
  throw new Error(`${label} already exists; task destinations must be newly created.`);
}

function assertNoUnresolvedTokens(output) {
  const unresolved = output.match(/{{[^{}]+}}/);
  if (unresolved) throw new Error(`Unresolved or unsupported template token: ${unresolved[0]}`);
}

function renderJson(template, options) {
  const values = {
    NAME: options.name,
    DISPLAY_NAME: options.displayName,
    DESCRIPTION: options.description,
    VERSION: options.version,
  };
  let output = template;
  // JSON templates intentionally use unquoted display/description placeholders.
  output = output.replaceAll('{{DESCRIPTION}}', JSON.stringify(values.DESCRIPTION));
  output = output.replaceAll('{{DISPLAY_NAME}}', JSON.stringify(values.DISPLAY_NAME));
  output = output.replaceAll('{{NAME}}', values.NAME).replaceAll('{{VERSION}}', values.VERSION);
  assertNoUnresolvedTokens(output);
  return output;
}

function markdownInline(value) {
  return value
    .replace(/\r\n?|\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\\/g, '\\\\')
    .replace(/([#`*_[\]])/g, '\\$1');
}

function renderMarkdown(template, options) {
  const values = {
    NAME: options.name,
    DISPLAY_NAME: options.displayName,
    DESCRIPTION: options.description,
    VERSION: options.version,
  };
  let output = template;
  for (const token of TOKEN_VALUES) output = output.replaceAll(`{{${token}}}`, markdownInline(values[token]));
  assertNoUnresolvedTokens(output);
  return output;
}

function writeGeneratedFile(root, relativePath, content, files) {
  const target = path.resolve(root, relativePath);
  assertInside(root, target, 'generated file');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
  files.push(target);
}

function readme(options) {
  const selected = options.components.join(', ');
  const publicEntries = [];
  if (options.components.includes('skill')) publicEntries.push('Skill');
  if (options.components.includes('command')) publicEntries.push('Command');
  const entryLine = publicEntries.length === 0
    ? 'Public entry: none; this scaffold has no manual entry.'
    : publicEntries.length === 1
      ? `Public entry: the ${publicEntries[0]} is the only public entry.`
      : `Public entries: ${publicEntries.join(' and ')}.`;
  const hookLine = options.components.includes('hook')
    ? 'Automatic event requires confirmed Hook completion before activation.'
    : 'No automatic activation is configured.';
  return [
    `# ${markdownInline(options.displayName)}`,
    '',
    'Type: WorkBuddy plugin scaffold.',
    `Description: ${markdownInline(options.description)}`,
    `Selected components: ${selected}.`,
    entryLine,
    'Shortest entry: use the selected public entry with the smallest necessary input.',
    hookLine,
    'Warning: activation and trigger claims require validation.',
    '',
  ].join('\n');
}

function generatePlugin(root, templates, options) {
  const files = [];
  writeGeneratedFile(root, '.codebuddy-plugin/plugin.json', templates.plugin, files);
  writeGeneratedFile(root, 'README.md', readme(options), files);
  for (const component of options.components) {
    if (component === 'skill') writeGeneratedFile(root, `skills/${options.name}/SKILL.md`, templates.skill, files);
    if (component === 'command') writeGeneratedFile(root, `commands/${options.name}.md`, templates.command, files);
    if (component === 'hook') writeGeneratedFile(root, 'hooks/hooks.json', templates.hook, files);
    if (component === 'agent') writeGeneratedFile(root, `agents/${options.name}.md`, templates.agent, files);
    if (component === 'mcp') writeGeneratedFile(root, '.mcp.json', templates.mcp, files);
  }
  return files;
}

function removeIfNew(outputDir, destination, created) {
  if (!created) return;
  let stat;
  try {
    stat = fs.lstatSync(destination);
  } catch (error) {
    if (error && error.code === 'ENOENT') return;
    throw error;
  }
  assertDirectChild(outputDir, destination, 'cleanup destination');
  if (stat.isSymbolicLink() || !stat.isDirectory()) return;
  fs.rmSync(destination, { recursive: true, force: true });
}

function createDestination(destination, label) {
  try {
    fs.mkdirSync(destination);
  } catch (error) {
    if (error && error.code === 'EEXIST') throw new Error(`${label} already exists; task destinations must be newly created.`);
    throw error;
  }
}

function scaffoldWorkflow(options) {
  const normalized = normalizeOptions(options);
  const templates = renderAndValidateTemplates(readTemplates(), normalized);
  assertDestinationAvailable(normalized.pluginDir, 'Plugin destination');
  assertDestinationAvailable(normalized.marketplaceDir, 'Marketplace destination');
  let createdPluginDir = false;
  let createdMarketplaceDir = false;
  try {
    fs.mkdirSync(normalized.outputDir, { recursive: true });
    createDestination(normalized.pluginDir, 'Plugin destination');
    createdPluginDir = true;
    const standaloneFiles = generatePlugin(normalized.pluginDir, templates, normalized);
    createDestination(normalized.marketplaceDir, 'Marketplace destination');
    createdMarketplaceDir = true;
    const marketplaceFiles = [];
    writeGeneratedFile(normalized.marketplaceDir, '.codebuddy-plugin/marketplace.json', templates.marketplace, marketplaceFiles);
    const copyRoot = path.resolve(normalized.marketplaceDir, 'plugins', normalized.name);
    assertInside(normalized.marketplaceDir, copyRoot, 'Marketplace plugin copy');
    fs.mkdirSync(path.dirname(copyRoot), { recursive: true });
    fs.cpSync(normalized.pluginDir, copyRoot, { recursive: true, errorOnExist: true, force: false });
    const copyFiles = listFiles(copyRoot);
    return {
      pluginDir: normalized.pluginDir,
      marketplaceDir: normalized.marketplaceDir,
      files: [...standaloneFiles, ...marketplaceFiles, ...copyFiles].sort(),
    };
  } catch (error) {
    removeIfNew(normalized.outputDir, normalized.marketplaceDir, createdMarketplaceDir);
    removeIfNew(normalized.outputDir, normalized.pluginDir, createdPluginDir);
    throw error;
  }
}

function listFiles(root) {
  const files = [];
  function visit(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) visit(full);
      else files.push(full);
    }
  }
  visit(root);
  return files;
}

function parseArgs(argv) {
  if (!Array.isArray(argv)) throw new Error('Arguments must be an array.');
  const flags = new Map([
    ['--name', 'name'], ['--display-name', 'displayName'], ['--description', 'description'],
    ['--components', 'components'], ['--output', 'outputDir'], ['--version', 'version'],
  ]);
  const values = {};
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    if (!flags.has(flag)) throw new Error(`Unknown flag: ${flag}`);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`Flag ${flag} requires a value.`);
    const key = flags.get(flag);
    if (Object.hasOwn(values, key)) throw new Error(`Duplicate flag: ${flag}`);
    values[key] = value;
  }
  for (const key of ['name', 'description', 'components', 'outputDir']) {
    if (!Object.hasOwn(values, key)) throw new Error(`Missing required flag: --${key === 'outputDir' ? 'output' : key === 'displayName' ? 'display-name' : key}`);
  }
  return {
    name: values.name,
    displayName: values.displayName === undefined ? values.name : values.displayName,
    description: values.description,
    components: values.components.split(','),
    outputDir: values.outputDir,
    version: values.version === undefined ? '1.0.0' : values.version,
  };
}

if (require.main === module) {
  try {
    const result = scaffoldWorkflow(parseArgs(process.argv.slice(2)));
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 2;
  }
}

module.exports = { validateName, scaffoldWorkflow, parseArgs };
