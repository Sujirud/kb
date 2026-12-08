import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { NodeVault } from '../node/node-vault.ts';

describe('NodeVault on Windows paths', () => {
  const vault = new NodeVault('C:\\Users\\owner\\kb', path.win32);

  test('turns vault paths into Windows paths', () => {
    expect(vault.toOsPath('notes/net/tcp/index.md')).toBe('C:\\Users\\owner\\kb\\notes\\net\\tcp\\index.md');
  });

  test('turns Windows paths into vault paths with "/"', () => {
    expect(vault.toVaultPath('C:\\Users\\owner\\kb\\notes\\net\\tcp\\index.md')).toBe('notes/net/tcp/index.md');
    expect(vault.toVaultPath('c:\\users\\owner\\KB\\notes')).toBe('notes');
    expect(vault.toVaultPath('C:\\Users\\owner\\kb')).toBe('');
  });

  test('refuses paths outside the vault', () => {
    expect(vault.toVaultPath('C:\\Users\\owner\\kb-other\\notes')).toBeUndefined();
    expect(vault.toVaultPath('D:\\kb\\notes')).toBeUndefined();
    expect(() => vault.toOsPath('notes/../../secret')).toThrow('Not a vault path');
    expect(() => vault.toOsPath('notes\\..\\..\\secret')).toThrow('Not a vault path');
    expect(() => vault.toOsPath('C:/secret')).toThrow('Not a vault path');
  });
});

describe('NodeVault on POSIX paths', () => {
  const vault = new NodeVault('/home/owner/kb', path.posix);

  test('converts both ways and refuses paths outside the vault', () => {
    expect(vault.toOsPath('notes/net/tcp/index.md')).toBe('/home/owner/kb/notes/net/tcp/index.md');
    expect(vault.toVaultPath('/home/owner/kb/notes/net')).toBe('notes/net');
    expect(vault.toVaultPath('/home/owner/kb/../other')).toBeUndefined();
    expect(() => vault.toOsPath('/etc/passwd')).toThrow('Not a vault path');
  });
});
