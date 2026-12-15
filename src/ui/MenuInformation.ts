/** Optional native hover help. Dynamic menu titles are suppressed on entry as well as on toggle. */
export class MenuInformation {
  private enabled=true;
  constructor(private root:HTMLElement){
    const enter=(event:Event)=>{
      if(this.enabled)return;
      const target=(event.target as Element|null)?.closest<HTMLElement>('[title]');
      if(target&&root.contains(target))this.hide(target);
    };
    root.addEventListener('pointerover',enter,true);
    root.addEventListener('focusin',enter,true);
  }
  private hide(target:HTMLElement):void {
    target.dataset.menuTitle=target.getAttribute('title')??'';
    if(target.dataset.menuTitle && !target.textContent?.trim() &&
       target.matches('button,a,[role="button"]') && !target.matches('[aria-label],[aria-labelledby]')){
      target.setAttribute('aria-label',target.dataset.menuTitle);
    }
    target.removeAttribute('title');
  }
  setEnabled(enabled:boolean):void {
    this.enabled=enabled;
    if(!enabled){for(const target of this.root.querySelectorAll<HTMLElement>('[title]'))this.hide(target);}
    else for(const target of this.root.querySelectorAll<HTMLElement>('[data-menu-title]')){
      if(!target.hasAttribute('title'))target.setAttribute('title',target.dataset.menuTitle!);
      delete target.dataset.menuTitle;
    }
  }
}
