import { AnimatePresence, motion } from 'framer-motion';

export default function AuthMotionCard({ children, mode, shake }) {
  return <motion.div
    layout
    className={`auth-card auth-card-glass ${shake ? 'auth-card-shaking' : ''}`}
    animate={shake ? { x: [0, -10, 10, -8, 8, 0] } : { x: 0 }}
    transition={{ layout: { type: 'spring', stiffness: 280, damping: 28 }, x: { duration: 0.38 } }}
  >
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={mode} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
        {children}
      </motion.div>
    </AnimatePresence>
  </motion.div>;
}
