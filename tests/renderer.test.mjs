import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Renderer } from '../js/renderer.js';

// 只做 createSnapshot 用得到的部分：cloneNode、style、classList、querySelectorAll('[data-target]')
function fakeContainer(numbers) {
  const nodes = numbers.map(([target, textContent]) => ({ dataset: { target }, textContent }));
  const classes = new Set();
  return {
    nodes,
    classes,
    style: {},
    classList: { add: name => classes.add(name) },
    querySelectorAll: selector => (selector === '[data-target]' ? nodes : []),
    cloneNode() {
      return fakeContainer(nodes.map(n => [n.dataset.target, n.textContent]));
    }
  };
}

test('截圖副本：動畫中途的數字換成含千分位的最終值，原畫面不動', () => {
  const live = fakeContainer([['2345', '78'], ['86765', '0'], ['7', '3']]);

  const snapshot = new Renderer({}).createSnapshot(live);

  assert.deepEqual(
    snapshot.nodes.map(n => n.textContent),
    [(2345).toLocaleString(), (86765).toLocaleString(), '7']
  );
  assert.deepEqual(live.nodes.map(n => n.textContent), ['78', '0', '3']);
  assert.equal(snapshot.style.transform, 'none');
  assert.ok(snapshot.classes.has('screenshot-mode'));
  assert.equal(live.classes.size, 0);
});
