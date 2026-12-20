import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const box = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../public/complete.js', import.meta.url), 'utf8'), box);
const t = (input, ctx = {}) => box.completeCommand(input, { mc: '1.12.2', loader: 'forge', players: ['Max', 'Lena'], ...ctx }).items.map(x => x.text).join(' ');

test('commands complete by prefix, by slip of the finger, and with a slash', () => {
  assert.equal(t('whi'), 'whitelist');
  assert.equal(t('/whi'), 'whitelist');
  assert.equal(t('wihtelist'), 'whitelist');
  assert.match(t(''), /ban .*whitelist/);
  assert.equal(t('zzzzzz'), '');
});
test('arguments and players complete', () => {
  assert.equal(t('whitelist add '), 'Lena Max');
  assert.equal(t('op ma'), 'Max');
  assert.equal(t('time set d'), 'day');
  assert.equal(t('gamerule keep'), 'keepInventory');
  assert.equal(t('gamerule keepInventory '), 'false true');
  assert.equal(box.completeCommand('say ', { mc: '1.12.2' }).hint, '<message>');
});
test('only commands of this Minecraft version and loader show up', () => {
  assert.equal(t('toggled'), 'toggledownfall');
  assert.equal(t('toggled', { mc: '26.4' }), '');
  assert.equal(t('datap'), '');
  assert.equal(t('datap', { mc: '1.20.1' }), 'datapack');
  assert.equal(t('gamerule keep', { mc: '26.4' }), '');
  assert.equal(t('gamerule keep', { mc: '1.21.1' }), 'keepInventory');
  assert.match(t('forge '), /tps/);
  assert.equal(t('mspt', { loader: 'paper' }), 'mspt');
});
test('modded commands are learned from help output', () => {
  const learned = box.learnCommands(['[12:00:00] [Server thread/INFO]: /ftbteams <create|join>', '[12:00:00] [Server thread/INFO]: <Max> /nope hi']);
  assert.deepEqual(Object.keys(learned), ['ftbteams']);
  assert.equal(t('ftb', { learned }), 'ftbteams');
});
