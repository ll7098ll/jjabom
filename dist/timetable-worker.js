'use strict';

// Generate one draft or successive comparison candidates off the UI thread.
importScripts('visits.js','engine.js');
self.onmessage = ({data:model}) => self.postMessage(TimetableEngine.generate(model));
