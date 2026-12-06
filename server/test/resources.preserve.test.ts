import { describe, expect, it } from 'vitest';
import { getResourcesFromYaml, setResourcesInYaml } from '../src/services/resources.js';

// Shaped like the real stacks: flow lists, comments, aligned inline comments, mem_limit only.
const STACK = `services:
  adguard:
    image: adguard/adguardhome:latest  # pinned by digest elsewhere
    ports: ["53:53/udp", "3000:3000"]
    mem_limit: 512m
    labels:
      # DNS for the whole house: never auto-update
      dockwatch.update.exclude: "true"
      com.example.team: "infra"
`;

const LIST_STACK = `services:
  web:
    image: nginx:latest
    labels:
      - "traefik.enable=true"
      # updates are done by hand
      - "dockwatch.update.exclude=true"
      - "other=1"
`;

describe('setResourcesInYaml keeps the file intact', () => {
  it('returns the file byte for byte when nothing changes', () => {
    const current = getResourcesFromYaml(STACK, 'adguard');
    expect(setResourcesInYaml(STACK, 'adguard', current)).toBe(STACK);
  });

  it('turning exclude off keeps flow lists, other labels and moves the comment to the next label', () => {
    const current = getResourcesFromYaml(STACK, 'adguard');
    const out = setResourcesInYaml(STACK, 'adguard', { ...current, update_excluded: false });
    expect(out).toContain('ports: ["53:53/udp", "3000:3000"]');
    expect(out).not.toContain('dockwatch.update.exclude');
    expect(out).toContain('# DNS for the whole house: never auto-update\n      com.example.team: "infra"');
    expect(out).toContain('mem_limit: 512m');
    expect(out).not.toContain('deploy:');
    // Only the label line goes away; everything else is byte-identical.
    expect(out).toBe(STACK.replace('      dockwatch.update.exclude: "true"\n', ''));
  });

  it('turning exclude back on adds the label and leaves the rest alone', () => {
    const off = setResourcesInYaml(STACK, 'adguard', { ...getResourcesFromYaml(STACK, 'adguard'), update_excluded: false });
    const on = setResourcesInYaml(off, 'adguard', { ...getResourcesFromYaml(off, 'adguard'), update_excluded: true });
    expect(on).toContain('dockwatch.update.exclude: "true"');
    expect(on).toContain('ports: ["53:53/udp", "3000:3000"]');
    expect(on).toContain('com.example.team: "infra"');
  });

  it('changing a memory limit on a mem_limit-only service does not add a deploy block', () => {
    const current = getResourcesFromYaml(STACK, 'adguard');
    const out = setResourcesInYaml(STACK, 'adguard', { ...current, limits_memory: '1g' });
    expect(out).toContain('mem_limit: 1g');
    expect(out).not.toContain('deploy:');
    expect(out).toContain('# DNS for the whole house: never auto-update\n      dockwatch.update.exclude: "true"');
  });

  it('list-style labels: removing the exclude label keeps its comment and the other entries in place', () => {
    const current = getResourcesFromYaml(LIST_STACK, 'web');
    expect(current.update_excluded).toBe(true);
    const out = setResourcesInYaml(LIST_STACK, 'web', { ...current, update_excluded: false });
    expect(out).toContain('- "traefik.enable=true"\n      # updates are done by hand\n      - "other=1"');
  });

  it('list-style labels: an unchanged toggle is a no-op', () => {
    const current = getResourcesFromYaml(LIST_STACK, 'web');
    expect(setResourcesInYaml(LIST_STACK, 'web', current)).toBe(LIST_STACK);
  });
});
