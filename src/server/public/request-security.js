(() => {
  const token=document.querySelector('meta[name="request-token"]').content;
  const originalFetch=window.fetch.bind(window);
  window.fetch=(input,init={})=> {
    const url=new URL(input instanceof Request ? input.url : input,location.href);
    const method=(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if(url.origin===location.origin && !['GET','HEAD','OPTIONS'].includes(method)) {
      const headers=new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
      headers.set('X-Request-Token',token);
      if(init.body && !headers.has('Content-Type')) headers.set('Content-Type','application/json');
      init={...init,headers};
    }
    return originalFetch(input,init);
  };
})();
