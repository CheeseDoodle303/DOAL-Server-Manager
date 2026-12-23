const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')

module.exports = async ({ win, js, until, profile }) => {
  const directory = path.resolve('.cache', 'docs-captures')
  fs.mkdirSync(directory, { recursive: true })
  win.setSize(1200, 800)
  win.showInactive()
  const save = async name => {
    // Replace absolute fixture paths only in the rendered screenshot, never in application state.
    await js(`(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const fixture = ${JSON.stringify(profile)};
      while (walker.nextNode()) {
        const node = walker.currentNode;
        node.data = node.data.replaceAll(fixture, 'C:\\\\Minecraft\\\\Servers');
      }
    })()`)
    assert(!(await js('document.body.innerText.includes(' + JSON.stringify(profile) + ')')))
    win.webContents.invalidate()
    await delay(350)
    const image = await win.webContents.capturePage(undefined, { stayHidden: true })
    assert(!image.isEmpty())
    fs.writeFileSync(path.join(directory, name + '.png'), image.toPNG())
  }
  await save('dashboard')
  await js("document.querySelector('.server-row-button').click()")
  await until("!!document.querySelector('.console-output')")
  await save('console')
}
