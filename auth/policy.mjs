export const ROLE_POLICY={
  admin:{label:'Admin',views:['overview','facebook','tiktok','actions','funnels','finance','users'],platformTabs:['campaigns','adsets','ads','accounts','channels','posts'],financeMode:'full',canExport:true,manageUsers:true,manageConnections:true},
  leader:{label:'Leader MKT',views:['overview','facebook','tiktok','actions','funnels','finance'],platformTabs:['campaigns','adsets','ads','accounts','channels','posts'],financeMode:'full',canExport:true},
  mb:{label:'Media Buyer',views:['overview','facebook','tiktok','funnels','finance'],platformTabs:['campaigns','adsets','ads','accounts'],stream:'Ads',financeMode:'balances',canExport:false},
  social:{label:'Social',views:['overview','facebook','tiktok','funnels','finance'],platformTabs:['campaigns','adsets','ads','accounts','channels','posts'],stream:'Social',financeMode:'balances',canExport:false},
  sale:{label:'Sale / CSKH',views:['access'],platformTabs:[],financeMode:'none',canExport:false},
  acct:{label:'Kế toán',views:['overview','finance'],platformTabs:[],financeMode:'full',canExport:true},
  bod:{label:'BOD',views:['overview','facebook','tiktok','funnels','finance'],platformTabs:['products','channels'],financeMode:'summary',canExport:true}
};
export const allows=(scope,value)=>Array.isArray(scope)&&(scope.includes('*')||scope.includes(value));
export const permissionsFor=role=>({...ROLE_POLICY[role],views:[...ROLE_POLICY[role].views],platformTabs:[...ROLE_POLICY[role].platformTabs]});
export function projectReport(report,role){
  const permissions=permissionsFor(role),detail=report.platformDetail;
  if(role==='acct'){report.funnels=[];report.insights=[];report.platformDetail=null;}
  if(role==='bod'){
    report.accounts=[];report.funnels=[];
    if(detail){detail.accountRows=[];detail.campaigns=[];detail.adsets=[];detail.ads=[];detail.posts=[];
      detail.channels=detail.channels.map(({id,owner,...row})=>row);}
  }
  if(!permissions.views.includes('actions'))report.insights=role==='bod'?report.insights:[];
  if(detail){
    if(!permissions.platformTabs.includes('channels'))detail.channels=[];
    if(!permissions.platformTabs.includes('posts'))detail.posts=[];
  }
  return {...report,permissions};
}
