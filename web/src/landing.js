import { copyText } from './models/reference-copy.js'
import { directoryFooter } from './directory-footer.js'
import EmblaCarousel from 'embla-carousel'
import snapshot from './catalog.json'
import './landing.css'
import './hero-art.css'
import './feature-front.css'

const repo = 'https://github.com/imagine-art/OpenFal'
const docs = repo + '#quick-start'
const products = [
  ['Browse','Find a model for your project','Pick a task and compare what each model needs. You can browse without a key. Paid models use your own account.', 'Explore models', '#explore', ['Search by task','Compare models','Try an example']],
  ['Share work','Use computers you trust','Connect the desktop app to see which computers can help make pictures.', 'Manage computers','#serverless',['Check availability','Distribute work','Track progress']],
  ['This computer','Make a picture from words','Use the desktop app and ComfyUI to make pictures on your computer. You can check the download size before you start.', 'Open image maker','#playground/comfyui',['Choose a model','Describe a picture','Download the result']],
]
const groups = [
  ['Image & video', /^(text-to-image|image-to-video|text-to-video)$/],
  ['Audio & voice', /audio|speech/],
  ['3D', /3d/],
  ['World models', /world|3d/],
  ['Editing', /^(image-to-image|video-to-video)$/],
  ['All models', /./],
]
export function mountLanding({samples,comparisonSamples=samples,connect,models=snapshot,carousel=EmblaCarousel}) {
const page = document.createElement('div')
const selection = `Explore a selection of ${models.length} image, video, audio and 3D tools. The covers are illustrations.`
page.className='fal-front'
page.innerHTML=`
  <div class="fal-nav">
    <a class="fal-wordmark" href="#home"><img src="./logo-on-light.svg" alt="OpenFal"></a>
    <button class="fal-menu" aria-expanded="false" aria-controls="fal-links" aria-label="Toggle navigation">☰</button>
    <div id="fal-links">
      <button class="fal-choose" type="button" aria-haspopup="dialog">Choose model</button>
      <details><summary>Products</summary><div><a href="#imagineart">ImagineArt</a><a href="#explore">Model gallery</a><a href="#serverless">Manage computers</a><a href="#compute">Compute</a><a href="#dashboard">Dashboard</a><a href="#agent">Agent</a><a href="#models">All models</a><a href="#tools">Free tools</a><a href="#speech">Text to speech</a><a href="#audio">Audio editor</a><a href="#mesh">3D viewer</a><a href="#colab">Google Colab</a><a href="#workflows">Workflows</a><a href="#sandbox">Sandbox</a><a href="#jobs">Queue</a><a href="#worlds">Panoramas</a><a href="#training">Training</a></div></details>
      <a href="#rates">Rates</a><a href="${docs}">Docs</a><a href="#tools">Tools</a><a href="#workflows">Workflows</a>
      <details><summary>Resources</summary><div><a href="#connectors">Connect an assistant</a><a href="#playground">Playground</a><a href="#history">History</a><a href="#estimate">Estimate costs</a><a href="#keys">API keys</a><a href="#assets">Saved media</a><a href="#templates">Workflow templates</a><a href="#release-notes">Changelog</a><a href="${repo}">GitHub</a><a href="${repo}/issues">Support</a></div></details>
    </div>
    <div class="fal-actions"><button type="button" aria-haspopup="dialog">Choose model</button><a href="#dashboard">Dashboard</a></div>
  </div>
  <section class="fal-band"><div>${[0,1].map(i=>['Photo editing','Image creation','Short films','Text to speech','Audio editing','3D scenes'].map(label=>'<span'+(i?' aria-hidden="true"':'')+'>'+label+'</span>').join('')).join('')}</div>
    <p>Start in this browser, install the desktop app or use a service with your own key.</p></section>
  <section class="fal-inset fal-open">
    <h2>Free and open source</h2>
    <div>
      <article><h3>Free to use</h3><p>The studio costs nothing. You only pay when you choose an online model, at the price that service lists.</p><a href="#rates">Compare rates</a></article>
      <article><h3>Open code</h3><p>Read the code, change it or run your own copy. OpenFal is published under the Apache 2.0 license.</p><a href="${repo}" target="_blank" rel="noreferrer">View on GitHub ↗</a></article>
      <article><h3>Built together</h3><p>Found a problem or have an idea? Tell us, or send the change yourself.</p><a href="${repo}/blob/main/CONTRIBUTING.md" target="_blank" rel="noreferrer">How to contribute ↗</a></article>
    </div>
  </section>
  <section class="fal-inset fal-products">
    <h2>How do you <br>want to start?</h2>
    <div class="fal-switch" role="group" aria-label="How to run"></div>
    <div class="fal-panel" role="region" aria-live="polite"><h3></h3><p></p><div>Use it to</div><div class="fal-uses"></div><a></a></div>
  </section>
  <section class="fal-inset fal-discover">
    <h2>Find the right model for<br>your image or video</h2>
    <div class="fal-pick"><div class="fal-groups" role="group" aria-label="Model categories"></div><p>${selection}</p></div>
    <div class="fal-rail-title"><a href="#explore">Browse the catalog　↗</a>
      <button aria-label="Previous models">←</button><button aria-label="Next models">→</button>
    </div>
    <div class="fal-window"><div class="fal-cards"></div></div>
  </section>
  <section class="fal-inset fal-reasons">
    <h2>Choose your next step</h2>
    <div class="fal-benefits">
      <article><h3>Compare pictures</h3><p>Try the same description with different models and compare the results side by side.</p><a href="#sandbox">Open Sandbox</a><div class="fal-graphic">One idea.<br>Two pictures.</div></article>
      <article><h3>Manage your computers</h3><p>Check which computers are connected and see what they are working on.</p><a href="#serverless">View computers</a><div class="fal-graphic"><img src="./mark.svg" alt=""></div></article>
      <article><h3>Call a model from code</h3><p>See how to create a picture from your own app with a single request.</p><a href="${docs}">Documentation</a><div class="fal-graphic fal-example">
        <div><strong>Z-Image Turbo</strong><br>“Morning haze above an alpine lake”</div>
        <details><summary>Advanced · View command</summary>
          <p>Start the manual runner with Z-Image Turbo ready. Set STUDIO_TOKEN to the pairing token in your terminal.</p>
          <pre></pre><button type="button">Copy request</button>
        </details>
      </div></article>
      <article class="fal-costs"><h3>Set a spending limit</h3><p>Set a warning or block requests when your estimated spending reaches your limit.</p><a href="#spending">Manage spending</a><div class="fal-graphic">Per image<br>or per second?</div></article>
    </div>
  </section>
  <section class="fal-inset fal-business">
    <h2>Your workspace</h2>
    <p>Find saved work, check a request or keep track of usage.</p>
    <div class="fal-compare-preview"><div>Explore<div class="fal-uses"><span>●　Saved media</span><span>●　Models</span><span>●　Usage</span></div></div><a href="#dashboard">Open dashboard ↗</a></div>
    <a href="#assets"><h3>Saved media</h3><span>Reopen a picture, edit it or download a copy.</span></a>
    <a href="#usage"><h3>Recent activity</h3><span>See which requests finished and how long they took.</span></a>
    <a href="#workflows"><h3>Reusable media workflows</h3><span>Connect steps on a canvas and save a workflow to use again.</span></a>
    <a href="#deployments"><h3>Model connections</h3><span>Set up an image model for your own apps to use.</span></a>
  </section>
  <section class="fal-inset fal-stories">
    <div class="fal-display"><span>Try</span> <span>a</span> <span>project</span></div>
    <div class="fal-cases">
      <a href="#playground/browser/first"><b>Landscape Studio</b><p>Pick a scene, blend in a photo and save your mountain postcard.</p><strong>Make a postcard ↗</strong></a>
      <a href="#worlds"><b>Worlds</b><p>Look around a panorama and save a view as a picture.</p><strong>View panoramas ↗</strong></a>
      <a href="#agent"><b>Agent</b><p>Sketch the idea in words. Review the settings before sending a request.</p><strong>Open Agent ↗</strong></a>
    </div>
    <div class="fal-display"><span>Pixel art</span></div>
    <div class="fal-final"><h2>Draw a tiny red apple.</h2><p>Start with an example or describe another small object in English. Your first drawing loads a 35.6 MB model in this browser.</p><a href="#playground/sprite">Draw pixel art</a> <a href="#tools">Choose another tool</a></div>
  </section>
`
document.querySelector('#home').after(page)
const $=s=>page.querySelector(s)
const menu=$('.fal-menu')
function close(){
  menu.setAttribute('aria-expanded','false')
  page.querySelectorAll('.fal-nav details').forEach(item=>item.open=false)
}
menu.onclick=()=>menu.setAttribute('aria-expanded',String(menu.getAttribute('aria-expanded')!=='true'))
const events=new AbortController()
const options={signal:events.signal}
document.addEventListener('click',e=>{
  if(!e.target.closest('.fal-nav') || e.target.closest('a'))close()
  else if(e.target.closest('summary'))page.querySelectorAll('.fal-nav details').forEach(d=>{if(!d.contains(e.target))d.open=false})
},options)
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return
  const expanded = $('.fal-nav details[open] summary')
  if (menu.getAttribute('aria-expanded') === 'true') menu.focus()
  else expanded?.focus()
  close()
}, options)
$('.fal-actions button').onclick=connect
$('.fal-choose').onclick=()=>{
  close()
  // The dialog restores focus to its opener. The menu item is now hidden.
  menu.focus({ preventScroll: true })
  connect()
}
function scrollCost(){
  if(location.hash==='#costs') requestAnimationFrame(()=>$('.fal-costs').scrollIntoView())
}
window.addEventListener('hashchange',scrollCost,options)
page.querySelector('[href="#costs"]')?.addEventListener('click',scrollCost)
scrollCost()
function switches(selector, rows, select){
  const el=$(selector)
  for(const [name] of rows){
    const b=document.createElement('button')
    b.textContent=name
    b.onclick=()=>{
      for(const item of el.children)item.setAttribute('aria-pressed',String(item===b))
      select([...el.children].indexOf(b))
    }
    el.append(b)
  }
  el.addEventListener('keydown', (event) => {
    const index = [...el.children].indexOf(event.target)
    if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const count = el.children.length
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? count-1 :
      (index + (event.key === 'ArrowRight' ? 1 : -1) + count) % count
    el.children[next].focus()
    el.children[next].click()
  }, options)
  el.firstElementChild.click()
}
switches('.fal-switch',products,i=>{
  const [title,line,copy,action,href,tags]=products[i]
  const panel=$('.fal-panel')
  panel.dataset.index=i
  panel.querySelector('h3').innerText=title+'\n'+line
  panel.setAttribute('aria-label',title)
  panel.querySelector('p').textContent=copy
  panel.querySelector('a').href=href
  panel.querySelector('a').textContent=action+' ↗'
  $('.fal-panel .fal-uses').innerHTML=tags.map(t=>'<span>●　'+t+'</span>').join('')
})
const cardLink=id=>'#detail/'+encodeURIComponent(id)
const rail=carousel($('.fal-window'),{align:'start',dragFree:true,loop:true})
$('.fal-window').setAttribute('aria-roledescription','carousel')
$('.fal-window').setAttribute('aria-label','Model previews')
$('.fal-window').setAttribute('role','region')
switches('.fal-groups',groups,i=>{
  const cards=$('.fal-cards')
  cards.replaceChildren()
  const featured=['minimax/h3-max/image-to-video','bytedance/seedance-2.5/reference-to-video','blackforestlabs/flux-3.1/edit-image','openai/gpt-image-2.6/sunburst/text-to-image']
  const rank=m=>featured.includes(m[0])?featured.indexOf(m[0]):featured.length
  const worlds=groups[i][0]==='World models'
  const explore=$('.fal-rail-title a')
  explore.href=worlds?'#worlds':'#models'
  explore.textContent=worlds?'View panoramas ↗':'Browse the catalog ↗'
  $('.fal-pick p').textContent=worlds?'Start with a 3D asset, or open Worlds to explore a scene.':selection
  const list=models.filter(m=>groups[i][1].test(m[1]))
  if(!i)list.sort((a,b)=>rank(a)-rank(b))
  for(const [id,category,name,url] of list.slice(0,14)){
    const a=document.createElement('a')
    a.href=cardLink(id)
    const img=new Image()
    img.alt=''
    img.loading='lazy'
    img.src=url||samples[cards.children.length%samples.length]
    img.onerror=()=>{img.onerror=null;img.src=samples[0]||'./mark.svg'}
    const label=document.createElement('strong')
    label.textContent=name
    const tag=document.createElement('small')
    tag.textContent=category.replaceAll('-',' ')
    const info=document.createElement('p')
    info.textContent='See what to provide and which settings you can change.'
    a.append(img,label,tag,info)
    cards.append(a)
  }
  rail.reInit({startIndex:0})
})
$('.fal-rail-title button').onclick=()=>rail.scrollPrev()
$('.fal-rail-title button:last-child').onclick=()=>rail.scrollNext()
page.append(directoryFooter(models))
const snippet=$('.fal-benefits pre')
snippet.textContent=`curl http://127.0.0.1:8789/generate -H "Authorization: Bearer $STUDIO_TOKEN" -H "Content-Type: application/json" -d '{ "provider": "comfyui", "model": "Z-Image Turbo", "prompt": "Morning haze above an alpine lake" }'`
$('.fal-benefits button').onclick = e => copyText(e.currentTarget, snippet.textContent)
document.querySelectorAll('#home .fal-compare-preview img').forEach((img, i) => {
  img.src = comparisonSamples[i]
})
document.querySelector('#home .fal-print img').src = samples[0]
const movie = document.querySelector('#home .sf-scene')
const toggle = document.querySelector('#home .fal-toggle')
document.querySelector('#sfSetup').addEventListener('click',connect,options)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let playing = !reduced.matches
const syncToggle = () => {
  toggle.textContent = movie.paused ? '▶' : 'Ⅱ'
  toggle.setAttribute('aria-label', movie.paused ? 'Play preview' : 'Pause preview')
}
const play = () => {
  if (!playing || document.hidden || !document.body.classList.contains('home')) return movie.pause()
  if (!movie.src) movie.src = './front/after-hours.mp4'
  movie.muted = true
  void movie.play().catch(syncToggle)
}
toggle.addEventListener('click', () => { playing = movie.paused; play() }, options)
movie.addEventListener('playing', syncToggle, options)
movie.addEventListener('pause', syncToggle, options)
reduced.addEventListener('change', () => { playing = !reduced.matches; play() }, options)
document.addEventListener('visibilitychange',play,options)
const watch = new MutationObserver(play)
watch.observe(document.body,{attributes:true,attributeFilter:['class']})
play()
return ()=>{events.abort();watch.disconnect();movie.pause();rail.destroy();page.remove()}
}
