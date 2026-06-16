import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Landing from './Landing';
import VaranasiMap from './VaranasiMap';
import MelbourneMap from './MelbourneMap';

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/varanasi" element={<VaranasiMap />} />
        <Route path="/melbourne" element={<MelbourneMap />} />
      </Routes>
    </Router>
  );
}
