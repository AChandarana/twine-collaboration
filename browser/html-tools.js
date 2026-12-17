function htmlTools(body){
 body.innerHTML=(active?'<h3>'+escape(active.name)+'</h3><button id="built" class="primary">View current HTML</button><p>Use Build → Publish to File to save a playable copy.</p><hr>':'')+'<h3>View an original HTML file</h3><p>Choose a local file to read its source without changing it.</p><input id="original" type="file" accept=".htm,.html,text/html"><hr><button id="credits">About this edition</button>'
 $('#original').onchange=async e=>{const f=e.target.files[0];if(f)source(f.name,await f.text())}
 $('#credits').onclick=()=>source('Twine Collaboration • Licenses',$('#licenses').textContent)
 if($('#built'))$('#built').onclick=async()=>{try{source('Current build · '+active.name,await api.build(active))}catch(e){notice(e.message)}}
}

