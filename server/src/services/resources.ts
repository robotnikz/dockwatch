import { parse, parseDocument, isMap, isSeq, isScalar, type Document, type YAMLMap } from 'yaml';
import { getComposeContent, getEnvContent, saveComposeContent } from './docker.js';
import { snapshotStack } from './stackHistory.js';

export interface ResourceConfig {
  limits_cpus?: string;
  limits_memory?: string;
  reservations_cpus?: string;
  reservations_memory?: string;
  update_excluded?: boolean;
  update_check_excluded?: boolean;
}

type ComposeService = Record<string, any>;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function isSafeKey(key: string): boolean {
  return !FORBIDDEN_KEYS.has(String(key));
}

function ensureSafeKey(key: string, context: string): void {
  if (!isSafeKey(key)) {
    throw new Error(`Invalid ${context}`);
  }
}

function hasOwn(obj: unknown, key: string): boolean {
  if (!obj || typeof obj !== 'object') return false;
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function createSafeRecord<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

function sanitizeParsedValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeParsedValue(entry));
  }

  if (value && typeof value === 'object') {
    const safe = createSafeRecord<unknown>();
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (!isSafeKey(key)) continue;
      safe[key] = sanitizeParsedValue(child);
    }
    return safe;
  }

  return value;
}

function parseSafeYaml(yamlContent: string): Record<string, unknown> {
  const parsed = parse(yamlContent);
  const safe = sanitizeParsedValue(parsed);
  return (safe && typeof safe === 'object' ? safe : createSafeRecord<unknown>()) as Record<string, unknown>;
}

function normalizeValue(value: unknown): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : undefined;
}

function firstValue(...values: unknown[]): string | undefined {
  for (const value of values) {
    const normalized = normalizeValue(value);
    if (normalized) {
      return normalized;
    }
  }

  return undefined;
}

function cleanupEmptyObject(target: Record<string, unknown>, key: string): void {
  const value = target[key];
  if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0) {
    delete target[key];
  }
}

function getResourcesFromDoc(doc: any, serviceName: string): ResourceConfig {
  if (!isSafeKey(serviceName)) return {};
  const services = doc?.services;
  if (!services || typeof services !== 'object' || !hasOwn(services, serviceName)) return {};
  const service = (services as Record<string, unknown>)[serviceName] as ComposeService | undefined;
  if (!service || typeof service !== 'object') return {};

  const deploy = service.deploy || {};
  const resources = deploy.resources || {};
  const limits = resources.limits || {};
  const reservations = resources.reservations || {};

  return {
    limits_cpus: firstValue(limits.cpus, service.cpus),
    limits_memory: firstValue(limits.memory, service.mem_limit),
    reservations_cpus: firstValue(reservations.cpus),
    reservations_memory: firstValue(reservations.memory, service.mem_reservation),
    update_excluded: isUpdateExcluded(service.labels),
    update_check_excluded: isUpdateCheckExcluded(service.labels),
  };
}

function normalizeConfig(config: ResourceConfig): ResourceConfig {
  return {
    limits_cpus: normalizeValue(config.limits_cpus),
    limits_memory: normalizeValue(config.limits_memory),
    reservations_cpus: normalizeValue(config.reservations_cpus),
    reservations_memory: normalizeValue(config.reservations_memory),
    update_excluded: Boolean(config.update_excluded),
    update_check_excluded: Boolean(config.update_check_excluded),
  };
}

function isUpdateExcluded(labels: unknown): boolean {
  if (!labels) return false;
  if (Array.isArray(labels)) {
    return labels.some((entry) => {
      if (typeof entry !== 'string') return false;
      const [key, value] = entry.split('=');
      return key === 'dockwatch.update.exclude' && String(value).trim().toLowerCase() === 'true';
    });
  }
  if (typeof labels === 'object') {
    const value = (labels as Record<string, unknown>)['dockwatch.update.exclude'];
    return String(value).trim().toLowerCase() === 'true';
  }
  return false;
}

function isUpdateCheckExcluded(labels: unknown): boolean {
  if (!labels) return false;
  if (Array.isArray(labels)) {
    return labels.some((entry) => {
      if (typeof entry !== 'string') return false;
      const [key, value] = entry.split('=');
      return key === 'dockwatch.update.check.exclude' && String(value).trim().toLowerCase() === 'true';
    });
  }
  if (typeof labels === 'object') {
    const value = (labels as Record<string, unknown>)['dockwatch.update.check.exclude'];
    return String(value).trim().toLowerCase() === 'true';
  }
  return false;
}

/** Move the comment above a node that is about to be removed onto the node that follows it. */
function keepCommentBefore(items: any[], index: number): void {
  const removed = items[index];
  const comment = removed?.key?.commentBefore ?? removed?.commentBefore;
  if (!comment) return;
  const next = items[index + 1];
  const target = next && (isScalar(next) ? next : next.key && typeof next.key === 'object' ? next.key : null);
  if (target) {
    target.commentBefore = target.commentBefore ? `${comment}\n${target.commentBefore}` : comment;
  }
}

/**
 * Add or remove a `key=true` label on a service node, keeping the label syntax (list or
 * map), the position of the label and every other label untouched. Returns whether the
 * document changed.
 */
function setBooleanLabel(doc: Document, service: YAMLMap, key: string, enabled: boolean): boolean {
  const labels = service.get('labels', true);

  if (isSeq(labels)) {
    const index = labels.items.findIndex((item) => {
      const value = isScalar(item) ? item.value : item;
      return typeof value === 'string' && value.trim().startsWith(`${key}=`);
    });
    if (index >= 0) {
      const item = labels.items[index];
      const current = String(isScalar(item) ? item.value : item).trim().slice(key.length + 1).trim().toLowerCase();
      if (enabled) {
        if (current === 'true') return false;
        if (isScalar(item)) item.value = `${key}=true`;
        else labels.items[index] = doc.createNode(`${key}=true`);
        return true;
      }
      keepCommentBefore(labels.items, index);
      labels.items.splice(index, 1);
      if (labels.items.length === 0) service.delete('labels');
      return true;
    }
    if (!enabled) return false;
    labels.add(`${key}=true`);
    return true;
  }

  if (isMap(labels)) {
    const index = labels.items.findIndex((pair) => (isScalar(pair.key) ? pair.key.value : pair.key) === key);
    if (index >= 0) {
      const pair = labels.items[index];
      const current = String(isScalar(pair.value) ? pair.value.value : pair.value).trim().toLowerCase();
      if (enabled) {
        if (current === 'true') return false;
        if (isScalar(pair.value)) pair.value.value = 'true';
        else pair.value = doc.createNode('true');
        return true;
      }
      keepCommentBefore(labels.items, index);
      labels.items.splice(index, 1);
      if (labels.items.length === 0) service.delete('labels');
      return true;
    }
    if (!enabled) return false;
    labels.set(key, 'true');
    return true;
  }

  if (enabled) {
    service.set('labels', doc.createNode({ [key]: 'true' }));
    return true;
  }
  if (labels === null || isScalar(labels)) {
    if (service.has('labels')) {
      service.delete('labels');
      return true;
    }
  }
  return false;
}

/** Set or remove a scalar; leaves the node (and its quoting) alone when the value is unchanged. */
function setOrDelete(doc: Document, path: string[], value: string | undefined): boolean {
  const current = doc.getIn(path, true);
  if (value) {
    const currentValue = isScalar(current) ? current.value : current;
    if (currentValue !== undefined && currentValue !== null && String(currentValue) === value) return false;
    if (isScalar(current)) {
      current.value = value;
    } else {
      doc.setIn(path, value);
    }
    return true;
  }
  if (doc.hasIn(path)) {
    doc.deleteIn(path);
    return true;
  }
  return false;
}

/**
 * One resource value can live in several compose fields (deploy.resources.* and the
 * service-level shorthand). Update the fields that already exist; only when none exists
 * yet, write all of them. This way saving a dialog never adds a second notation to a
 * service that consistently uses one.
 */
function setResourceField(doc: Document, paths: string[][], value: string | undefined): boolean {
  const present = paths.filter((path) => doc.hasIn(path));
  const targets = value ? (present.length > 0 ? present : paths) : present;
  let changed = false;
  for (const path of targets) {
    if (setOrDelete(doc, path, value)) changed = true;
  }
  return changed;
}

function deleteIfEmptyMap(doc: Document, path: string[]): boolean {
  const node = doc.getIn(path, true);
  if (isMap(node) && node.items.length === 0) {
    doc.deleteIn(path);
    return true;
  }
  return false;
}

/** Get current resource config for a specific service in a stack */
export function getResourcesFromYaml(yamlContent: string, serviceName: string): ResourceConfig {
  const doc = parseSafeYaml(yamlContent);
  return getResourcesFromDoc(doc, serviceName);
}

/**
 * The YAML printer normalises spacing (e.g. "image: x  # note" becomes "image: x # note").
 * Put back the original text of every line that is the same apart from such spacing,
 * so a save only shows the lines that really changed.
 */
function restoreUntouchedLines(original: string, output: string): string {
  const normalise = (line: string) => line.replace(/\s+#/g, ' #').replace(/\s+$/, '');
  const originals = new Map<string, string>();
  for (const line of original.split('\n')) {
    const key = normalise(line);
    if (!originals.has(key)) originals.set(key, line);
  }
  return output
    .split('\n')
    .map((line) => originals.get(normalise(line)) ?? line)
    .join('\n');
}

/**
 * Update resources for a service, returns the new YAML content. Edits the YAML document
 * in place, so comments, ordering and formatting of untouched parts are preserved.
 */
export function setResourcesInYaml(yamlContent: string, serviceName: string, config: ResourceConfig): string {
  ensureSafeKey(serviceName, 'service name');
  const doc = parseDocument(yamlContent);
  if (doc.errors.length > 0) {
    throw new Error(`Invalid YAML: ${doc.errors[0].message}`);
  }

  const service = doc.getIn(['services', serviceName], true);
  if (!isMap(service)) {
    throw new Error(`Service "${serviceName}" not found in compose file`);
  }
  const normalized = normalizeConfig(config);
  const svc = ['services', serviceName];

  let changed = false;

  // Update-exclusion is represented as compose label.
  if (setBooleanLabel(doc, service, 'dockwatch.update.exclude', Boolean(normalized.update_excluded))) changed = true;
  if (setBooleanLabel(doc, service, 'dockwatch.update.check.exclude', Boolean(normalized.update_check_excluded))) changed = true;

  // Limits (deploy.resources plus the compatible service-level fields)
  const res = [...svc, 'deploy', 'resources'];
  if (setResourceField(doc, [[...res, 'limits', 'cpus'], [...svc, 'cpus']], normalized.limits_cpus)) changed = true;
  if (setResourceField(doc, [[...res, 'limits', 'memory'], [...svc, 'mem_limit']], normalized.limits_memory)) changed = true;

  // Reservations (there is no service-level shorthand for a CPU reservation)
  if (setResourceField(doc, [[...res, 'reservations', 'cpus']], normalized.reservations_cpus)) changed = true;
  if (setResourceField(doc, [[...res, 'reservations', 'memory'], [...svc, 'mem_reservation']], normalized.reservations_memory)) changed = true;

  // Clean up empty objects
  if (deleteIfEmptyMap(doc, [...svc, 'deploy', 'resources', 'limits'])) changed = true;
  if (deleteIfEmptyMap(doc, [...svc, 'deploy', 'resources', 'reservations'])) changed = true;
  if (deleteIfEmptyMap(doc, [...svc, 'deploy', 'resources'])) changed = true;
  if (deleteIfEmptyMap(doc, [...svc, 'deploy'])) changed = true;

  // Nothing to do: hand back the file byte for byte (no reformatting of untouched files).
  if (!changed) return yamlContent;
  return restoreUntouchedLines(yamlContent, doc.toString({ lineWidth: 0, flowCollectionPadding: false }));
}

/** Get all services and their resource configs for a stack */
export async function getStackResources(stackName: string): Promise<Record<string, ResourceConfig>> {
  const content = await getComposeContent(stackName);
  const doc = parseSafeYaml(content);
  const result: Record<string, ResourceConfig> = createSafeRecord<ResourceConfig>();

  if (doc?.services && typeof doc.services === 'object') {
    for (const svcName of Object.keys(doc.services)) {
      if (!isSafeKey(svcName)) continue;
      result[svcName] = getResourcesFromDoc(doc, svcName);
    }
  }
  return result;
}

/** Update resources for a service and save the compose file */
export async function updateServiceResources(
  stackName: string,
  serviceName: string,
  config: ResourceConfig
): Promise<string> {
  const content = await getComposeContent(stackName);
  const newContent = setResourcesInYaml(content, serviceName, config);
  if (newContent === content) return content;
  try {
    await snapshotStack(stackName, { content, env: await getEnvContent(stackName) });
  } catch (err) {
    console.warn('[Resources] Could not save previous version of stack', stackName, err);
  }
  await saveComposeContent(stackName, newContent);
  return newContent;
}
