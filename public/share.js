'use strict'
const field = document.querySelector('#repo')
const board = document.querySelector('main')
const notice = document.querySelector('#status')
const channels = [
  ['LinkedIn', 'https://www.linkedin.com/feed/', 'Here is a project I built. What would you want to see in the first minute of the demo?'],
  ['Bluesky', 'https://bsky.app/', 'Testing a project. Is the first step clear?'],
  ['X', 'https://x.com/compose/post', 'What would make this easier to try?'],
  ['Reddit', 'https://www.reddit.com/submit', 'I built this and would appreciate feedback on the setup instructions. What would you change first?']
]
function render() {
  const params = new URLSearchParams(location.hash.slice(1))
  const repo = params.get('repo') || ''
  board.replaceChildren()
  field.value = repo
  notice.textContent = 'Enter a public owner/repo.'
  if (!/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(repo) || /\/\.{1,2}$/.test(repo)) return
  notice.textContent = 'Saved locally on this browser. Check community rules and character limits before posting.'
  const description = (params.get('description') || '').slice(0, 320)
  for (const [name, url, prompt] of channels) {
    const key = 'gittidy.post.v1.' + repo.toLowerCase() + ':' + name
    const item = document.querySelector('template').content.cloneNode(true)
    const draft = item.querySelector('textarea')
    const stage = item.querySelector('select')
    const info = item.querySelector('output')
    const count = item.querySelector('small')
    item.querySelector('h2').textContent = name
    const link = item.querySelector('a')
    link.href = url
    link.textContent = 'Open ' + name
    draft.value = [description || repo, prompt, 'https://github.com/' + repo].join('\n\n')
    try {
      const data = JSON.parse(localStorage.getItem(key) || '{}')
      if (typeof data.text === 'string') draft.value = data.text
      if (Array.from(stage.options).some(o => o.value === data.stage)) stage.value = data.stage
    } catch { notice.textContent = 'Storage unavailable or invalid. Copy drafts before leaving.' }
    function measure() { count.textContent = Array.from(draft.value).length + ' characters' }
    function save() {
      measure()
      try {
        localStorage.setItem(key, JSON.stringify({text:draft.value, stage:stage.value}))
        info.textContent = 'Saved on this browser'
      } catch { info.textContent = 'Cannot save here. Copy the draft before leaving.' }
    }
    draft.oninput = () => { stage.value = 'Draft'; save() }
    stage.onchange = save
    item.querySelector('button').onclick = async () => {
      try { await navigator.clipboard.writeText(draft.value); info.textContent = 'Copied' }
      catch { draft.select(); info.textContent = 'Text selected. Use Copy on your device.' }
    }
    measure()
    board.append(item)
  }
}
document.querySelector('form').onsubmit = event => {
  event.preventDefault()
  location.hash = new URLSearchParams({repo:field.value.trim()}).toString()
  render()
}
window.addEventListener('hashchange', render)
render()
