import React from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';

export default function Landing() {
  const navigate = useNavigate();

  return (
    <div style={{
      width: '100vw', height: '100vh', backgroundColor: '#0b0c10', color: '#c5c6c7',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      fontFamily: '"SF Pro Display", -apple-system, sans-serif', overflow: 'hidden', position: 'relative'
    }}>
      {/* Background glow effects */}
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.2 }}
        transition={{ duration: 2 }}
        style={{ position: 'absolute', top: '20%', left: '20%', width: '400px', height: '400px', background: 'radial-gradient(circle, #66fcf1 0%, transparent 70%)', filter: 'blur(80px)' }}
      />
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.15 }}
        transition={{ duration: 2, delay: 0.5 }}
        style={{ position: 'absolute', bottom: '10%', right: '15%', width: '500px', height: '500px', background: 'radial-gradient(circle, #ff8800 0%, transparent 70%)', filter: 'blur(100px)' }}
      />

      <motion.div 
        initial={{ y: -50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 1, ease: 'easeOut' }}
        style={{ textAlign: 'center', zIndex: 10 }}
      >
        <h1 style={{ fontSize: '4rem', color: '#66fcf1', margin: '0 0 10px 0', letterSpacing: '4px', textTransform: 'uppercase' }}>Project Vyuha</h1>
        <p style={{ fontSize: '1.2rem', color: '#888', maxWidth: '600px', margin: '0 auto 60px auto', lineHeight: '1.6' }}>
          Real-time mesh telemetry and 24-hour predictive AI engine. Select a deployment zone to initialize operations.
        </p>
      </motion.div>

      <div style={{ display: 'flex', gap: '40px', zIndex: 10 }}>
        {/* Varanasi Card */}
        <motion.div
          initial={{ x: -50, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.5, ease: 'easeOut' }}
          whileHover={{ scale: 1.05, boxShadow: '0 0 30px rgba(102, 252, 241, 0.4)' }}
          onClick={() => navigate('/varanasi')}
          style={{
            width: '350px', height: '450px', background: 'rgba(31, 40, 51, 0.6)', backdropFilter: 'blur(10px)',
            border: '1px solid #45a29e', borderRadius: '24px', cursor: 'pointer', padding: '40px',
            display: 'flex', flexDirection: 'column', justifyContent: 'space-between', transition: 'all 0.3s ease'
          }}
        >
          <div>
            <h2 style={{ color: '#fff', fontSize: '2rem', marginBottom: '10px' }}>Varanasi</h2>
            <div style={{ color: '#66fcf1', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '2px', marginBottom: '20px' }}>Live IoT Mesh</div>
            <p style={{ color: '#888', fontSize: '1rem', lineHeight: '1.5' }}>
              Connect to the live C++ ingestion server. Real-time dynamic emergency routing and stampede detection via edge nodes.
            </p>
          </div>
          <div style={{ alignSelf: 'flex-end', color: '#45a29e', fontSize: '2rem' }}>→</div>
        </motion.div>

        {/* Melbourne Card */}
        <motion.div
          initial={{ x: 50, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.7, ease: 'easeOut' }}
          whileHover={{ scale: 1.05, boxShadow: '0 0 30px rgba(255, 136, 0, 0.4)' }}
          onClick={() => navigate('/melbourne')}
          style={{
            width: '350px', height: '450px', background: 'rgba(31, 40, 51, 0.6)', backdropFilter: 'blur(10px)',
            border: '1px solid #ff8800', borderRadius: '24px', cursor: 'pointer', padding: '40px',
            display: 'flex', flexDirection: 'column', justifyContent: 'space-between', transition: 'all 0.3s ease'
          }}
        >
          <div>
            <h2 style={{ color: '#fff', fontSize: '2rem', marginBottom: '10px' }}>Melbourne</h2>
            <div style={{ color: '#ff8800', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '2px', marginBottom: '20px' }}>24-Hour AI Prediction</div>
            <p style={{ color: '#888', fontSize: '1rem', lineHeight: '1.5' }}>
              Interact with the Random Forest model trained on the official City of Melbourne Pedestrian Counting System.
            </p>
          </div>
          <div style={{ alignSelf: 'flex-end', color: '#ff8800', fontSize: '2rem' }}>→</div>
        </motion.div>
      </div>
    </div>
  );
}
