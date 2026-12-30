import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const icons = readFileSync(new URL('../pages/js/translator-icons.js', import.meta.url),'utf8');
const script = icons + readFileSync(new URL('../pages/js/phrase-navigation.js', import.meta.url),'utf8');
const location = new URL('https://example.org/team/translator/phrases?phrase=1');
function fixture(stored = new Map()) {
    const localStorage = {getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value)};
    const settings = {shortcuts:true};
    const panes = ['queue','feed'].map(pane=>({dataset:{pane},textContent:pane,replaceChildren(){},setAttribute(){}}));
    const modes = {querySelectorAll:()=>[],addEventListener:(key,fn)=>{events.mode=fn;}};
    const events = {}, calls = [], mounted = [];
    const target = { value:'Original', focus(){}, getBoundingClientRect:()=>({top:80,bottom:200}) };
    const feedback = {};
    const owner = 'translator:example';
    const view = {
        dataset:{viewOwner:owner}, setAttribute(){}, removeAttribute(){},
        querySelector: key => key === '[data-toolkit-target]' ? target : key.startsWith('[data-step=') ? {click:()=>calls.push(key)} : null,
        querySelectorAll: key => key.startsWith('[data-toolkit-target]') ? [target] : key === '[data-pane]' ? panes : [],
        replaceWith(next){ mounted.push(next); }
    };
    const shell = {
        dataset:{translatorOwner:owner},
        querySelector:key => key === '[data-phrase-feedback]' ? feedback : key === '[data-mode-controls]' ? modes : key === '[data-phrase-view]' ? view : null,
        addEventListener:(key,fn) => { events[key] = fn; }
    };
    runInNewContext(script, {
        localStorage,window:{ullmsTranslatorSettings:settings,fetch:true, AbortController, addEventListener(){},dispatchEvent(){}},
        document:{createElementNS:()=>({setAttribute(){},append(){}}),querySelector:key=>key.startsWith('dialog') ? null : shell, addEventListener(key,fn){events[key]=fn;},dispatchEvent(){}},
        history:{pushState(){},replaceState(){}}, Event, URL, URLSearchParams, AbortController, location, innerHeight:800,
        clearTimeout, FormData:class extends URLSearchParams {},
        fetch:(url,options) => new Promise(resolve => calls.push({url,options,resolve})),
        DOMParser:class { parseFromString(next){ return { querySelector:()=>next }; } }
    });
    const click = id => events.click({target:{closest:key => key === '[data-pane]' ? null : {href:location.href+id,dataset:{}}}, preventDefault(){}});
    const reply = async (i,ok=true) => {
        calls[i].resolve({ok,url:calls[i].url.href,text:async()=>({...view,id:i})});
        await new Promise(resolve => setImmediate(resolve));
    };
    return {settings,shell,calls,click,reply,mounted,feedback,target,events,view};
}

test('rapid selections ignore late responses and pause if the user starts editing',async () => {
    const {click,calls,reply,mounted,target} = fixture();
    click(2); click(3);
    assert.equal(calls[0].options.signal.aborted,true);
    await reply(1); await reply(0);
    assert.deepEqual(mounted.map(v=>v.id),[1]);
    click(4); target.value = 'New input'; await reply(2);
    assert.equal(mounted.length,1);
});
test('a failed save retains the editor and releases the saving lock',async () => {
    const {events,target,view,calls,mounted,feedback,reply} = fixture();
    target.value = 'පරිවර්තනය';
    // As in a browser: buttons named "action" shadow the form's action property.
    events.submit({target:{matches:key=>key.includes('edit'),action:{},getAttribute:()=>location.pathname + location.search},submitter:{matches:()=>false,value:'save-draft'},preventDefault(){}});
    assert.equal(view.inert,true);
    assert.equal(calls[0].options.body.get('action'),'save-draft');
    await reply(0,false);
    assert.equal(view.inert,false);
    assert.equal(mounted.length,0);
    assert.ok(feedback.textContent);
    assert.equal(target.value,'පරිවර්තනය');
});

test('mode presets share the typed field and save only the selected account preference', () => {
    const stored = new Map();
    const {events,view,target,calls,shell} = fixture(stored);
    assert.equal(shell.dataset.layoutMode,'standard');
    target.value='පෙළ';
    for (const [mode,queue,feed] of [['simple',false,false],['standard',true,false],['advanced',true,true]]) {
        events.mode({target:{closest:()=>({dataset:{mode}})}});
        assert.equal(view.dataset.queue,String(queue));
        assert.equal(view.dataset.feed,String(feed));
        assert.equal(target.value,'පෙළ');
    }
    assert.equal(calls.length,0);
    assert.equal(stored.get('ullms-phrase-mode:translator:example'),'advanced');
    assert.equal(fixture(stored).shell.dataset.layoutMode,'advanced');
});
test('Alt arrows respect composition, shortcut preference and native selects', () => {
    const {events,calls,settings} = fixture();
    const key = {key:'ArrowDown',altKey:true,target:{closest:()=>null},preventDefault(){}};
    events.keydown(key);
    events.keydown({...key,key:'ArrowUp'});
    events.keydown({...key,isComposing:true});
    events.keydown({...key,target:{closest:()=>true}});
    settings.shortcuts=false;
    events.keydown(key);
    assert.deepEqual(calls,['[data-step="1"]','[data-step="-1"]']);
});

test('toolbar glyphs expose names and retain the label of a layout preset', () => {
    const window = {};
    const element = () => ({
        dataset:{}, title:'', textContent:'', children:[],
        setAttribute(key,value){ this[key]=value; },
        replaceChildren(...nodes){ this.children=nodes; },
        append(node){ this.children.push(node); }
    });
    runInNewContext(icons,{window,document:{createElementNS:element,createElement:element}});
    const button = element();
    button.title = 'Editor only';
    button.textContent = 'Simple';
    window.ullmsTranslatorIcon(button,'simple',null,true);
    assert.equal(button['aria-label'],'Simple');
    assert.equal(button.children[1].textContent,'Simple');
    assert.equal(button.title,'Simple — Editor only');
    for (const [name,label] of [['mic','Voice typing'],['stop','Stop listening'],['copy','Copy translation'],['spell','Sinhala spelling'],['scratch','Scratchpad']]) {
        window.ullmsTranslatorIcon(button,name,label);
        assert.equal(button.title,label);
        assert.equal(button['aria-label'],label);
        assert.equal(button.children.length,1);
        assert.equal(button.children[0]['aria-hidden'],'true');
        assert.ok(button.children[0].children[0].d);
    }
});
