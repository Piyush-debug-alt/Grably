import { NavLink } from 'react-router-dom';

export function WorkspaceTabs({ label, links }) {
  if (links.length < 2) return null;
  return <nav className="workspace-tabs" aria-label={label}>
    {links.map(([path, text]) => <NavLink key={path} to={path} end>{text}</NavLink>)}
  </nav>;
}
