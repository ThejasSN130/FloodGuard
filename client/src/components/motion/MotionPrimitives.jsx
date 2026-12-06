import { useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

const spring = { type: 'spring', stiffness: 260, damping: 24 };

const staggerVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.075, delayChildren: 0.04 } }
};

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: spring }
};

const MotionElements = {
  div: motion.div,
  article: motion.article,
  section: motion.section
};

export function PageTransitionWrapper({ routeKey, children, className = '' }) {
  return <AnimatePresence mode="wait" initial={false}>
    <motion.div
      key={routeKey}
      className={`page-transition ${className}`.trim()}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={spring}
    >
      {children}
    </motion.div>
  </AnimatePresence>;
}

export function StaggerContainer({ children, className = '', as = 'div' }) {
  const Element = MotionElements[as] || motion.div;
  return <Element
    className={className}
    variants={staggerVariants}
    initial="hidden"
    whileInView="visible"
    viewport={{ once: true, amount: 0.12 }}
  >
    {children}
  </Element>;
}

export function StaggerItem({ children, className = '' }) {
  return <motion.div className={className} variants={itemVariants}>{children}</motion.div>;
}

export function TacticalCard({ children, className = '', as = 'div', ...props }) {
  const Element = MotionElements[as] || motion.div;
  const trackSpotlight = useCallback(event => {
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--spotlight-x', `${event.clientX - bounds.left}px`);
    event.currentTarget.style.setProperty('--spotlight-y', `${event.clientY - bounds.top}px`);
  }, []);

  return <Element
    {...props}
    className={`tactical-card ${className}`.trim()}
    onMouseMove={trackSpotlight}
    whileHover={{ y: -3 }}
    transition={spring}
  >
    {children}
  </Element>;
}

export function LivePulseBadge({ children = 'LIVE', tone = 'safe', className = '' }) {
  return <span className={`live-pulse-badge ${tone} ${className}`.trim()} role="status">
    <span className="live-pulse-ring" aria-hidden="true" />
    {children}
  </span>;
}

