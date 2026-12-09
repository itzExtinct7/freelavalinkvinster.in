(()=>{
 const headers=document.querySelectorAll(".top");
 headers.forEach((header,index)=>{
  const nav=header.querySelector(".page-nav");if(!nav)return;
  const current=location.pathname.replace(/\\.html$/,"").replace(/\\/$","")||"/";
  nav.querySelectorAll('a[href^="/"]').forEach(link=>{
   const path=new URL(link.getAttribute("href"),location.href).pathname.replace(/\\.html$/,"").replace(/\\/$","")||"/";
   if(path===current)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");
  });
  const button=document.createElement("button");button.type="button";button.className="nav-toggle";button.setAttribute("aria-expanded","false");
  if(!nav.id)nav.id="site-navigation-"+index;button.setAttribute("aria-controls",nav.id);
  button.innerHTML='<span class="nav-toggle-lines" aria-hidden="true"><i></i><i></i></span><span>Menu</span>';
  button.addEventListener("click",()=>{const open=button.getAttribute("aria-expanded")!=="true";button.setAttribute("aria-expanded",String(open));nav.classList.toggle("is-open",open);button.querySelector("span:last-child").textContent=open?"Close":"Menu";});
  nav.addEventListener("click",event=>{if(event.target.closest("a")&&matchMedia("(max-width: 760px)").matches){nav.classList.remove("is-open");button.setAttribute("aria-expanded","false");button.querySelector("span:last-child").textContent="Menu";}});
  header.insertBefore(button,nav);
 });
 document.addEventListener("keydown",event=>{if(event.key!=="Escape")return;document.querySelectorAll(".nav-toggle[aria-expanded=true]").forEach(button=>{button.setAttribute("aria-expanded","false");const nav=document.getElementById(button.getAttribute("aria-controls"));if(nav)nav.classList.remove("is-open");button.querySelector("span:last-child").textContent="Menu";});});
})();