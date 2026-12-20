import React from 'react';

/** Small, locally rendered table-tennis loading indicator. */
export function Loading({label='Wird geladen …'}:{label?:string}){
 return <div className="cms-loading" role="status" aria-live="polite">
  <span className="rally-animation" aria-hidden="true"><i className="rally-paddle left"/><i className="rally-ball"/><i className="rally-paddle right"/></span>
  <span>{label}</span>
 </div>;
}
