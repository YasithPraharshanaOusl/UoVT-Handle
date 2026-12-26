import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const sandbox = { window: {}, URL };
vm.runInNewContext(readFileSync(new URL('../pages/js/library-card.js', import.meta.url), 'utf8'), sandbox);
const { useCompactSubjectPicture } = sandbox.window.ullmsLibraryCard;
const video = {type:'yt',url:'https://www.youtube.com/playlist?list=example'};
const pdf = {type:'drive',url:'https://drive.google.com/file/d/example/view'};
test('only video-only subjects without an explicit cover use the compact category icon', () => {
    for (const category of ['lectureVideo','kuppi-classes','other-session']) {
        assert.equal(useCompactSubjectPicture({links:[video]},category),true);
        assert.equal(useCompactSubjectPicture({image:'/subject-images/default.svg',links:[video]},category),true);
        assert.equal(useCompactSubjectPicture({image:'/subject-images/math.svg',links:[video]},category),false);
        assert.equal(useCompactSubjectPicture({image:'https://example.com/image.jpg',links:[video]},category),false);
        assert.equal(useCompactSubjectPicture({links:[video,pdf]},category),false);
        assert.equal(useCompactSubjectPicture({links:[video],coverLinks:[video,pdf]},category),false);
        assert.equal(useCompactSubjectPicture({links:[{...pdf,type:'yt'}]},category),false);
        assert.equal(useCompactSubjectPicture({links:[{type:'yt',url:'https://example.org/notes.pdf'}]},category),false);
    }
    for (const category of ['lecturePresenNote','pastPaper','shortNote','studentHandbook','otherDocuments','custom-category']) {
        assert.equal(useCompactSubjectPicture({links:[video]},category),false);
    }
});
