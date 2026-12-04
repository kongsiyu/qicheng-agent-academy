/* Static assets only. Learning data stays in the browser, outside this cache. */
const CACHE = 'qicheng-static-v43';
const ASSETS = ['./','./index.html','./styles.css','./details.css','./project.css','./workflow.css','./tutor.css','./workshop.css?v=workshop-tools-20261204-11','./workshop-content.js?v=workshop-tools-20261204-11','./workshop-catalog.js?v=workshop-tools-20261204-11','./workshop-core.js?v=workshop-tools-20261204-11','./workshop-project.js?v=workshop-tools-20261204-11','./workshop-review.js?v=workshop-tools-20261204-11','./workshop-preview.js?v=workshop-tools-20261204-11','./workshop-assets.js?v=workshop-tools-20261204-11','./workshop-python.js?v=workshop-tools-20261204-11','./assets/vendor/xlsx.full.min.js?v=workshop-tools-20261204-11','./workshop-excel.js?v=workshop-tools-20261204-11','./workshop-browser.js?v=workshop-tools-20261204-11','./workshop-tools.js?v=workshop-tools-20261204-11','./workshop-agent.js?v=workshop-tools-20261204-11','./workshop-coach.js?v=workshop-tools-20261204-11','./workshop-ui.js?v=workshop-tools-20261204-11','./content.js','./curriculum.js','./scenario-courses.js','./assets/practice/reading-guide.pdf','./assets/practice/messy-orders.xlsx','./assets/practice/rename-sandbox.zip','./quality-core.js','./workflow-content.js','./workflow-core.js','./core.js','./assets/vendor/marked.umd.js','./markdown.js?v=workshop-tools-20261204-11','./beginner.js','./project-runner.js','./project.js','./workflow.js','./tutor-content.js','./tutor-courses-office.js','./tutor-courses-analysis.js','./tutor-courses-skills.js','./tutor-courses-work.js','./tutor-courses-life.js','./tutor-courses-personal.js','./tutor-courses-work-next.js','./tutor-courses-media.js','./tutor-courses-life-next.js','./course-works.js','./course-works-ui.js','./tutor-courses-work-advanced.js','./tutor-courses-life-advanced.js','./tutor-courses-projects.js','./course-expansion.js','./course-library.js','./course-library-ui.js','./tutor-catalog.js','./tutor-provider.js?v=workshop-tools-20261204-11','./tutor.js?v=workshop-tools-20261204-11','./app.js?v=workshop-tools-20261204-11','./favicon.svg','./manifest.webmanifest'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key=>key.startsWith('qicheng-static-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
  event.respondWith(fetch(event.request).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));}
    return response;
  }).catch(()=>caches.open(CACHE).then(cache=>cache.match(event.request).then(cached=>cached || (event.request.mode==='navigate'?cache.match('./index.html'):Response.error())))));
});
