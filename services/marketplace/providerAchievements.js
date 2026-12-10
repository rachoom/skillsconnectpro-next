// Private rolling-period achievements. No payment, public trust claims or routing bonuses.
export function providerAchievements(metrics) {
  if (!metrics) return null;
  const count = value => Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  const answered=count(metrics.answered), observed=count(metrics.observed);
  const samples=count(metrics.timeSamples), selected=count(metrics.selected), completed=count(metrics.completed);
  const quick = samples >= 3 && Number.isFinite(metrics.averageMinutes) && metrics.averageMinutes >= 0 && metrics.averageMinutes <= 30;
  const reliable = observed >= 5 && answered <= observed && answered * 100 >= observed * 80;
  return [
    {id:'first-reply',name:'First Response',description:'Respond to your first opportunity.',progress:Math.min(answered,1),target:1,earned:answered>=1,detail:answered>=1?'First response recorded':'Reply to an invitation to begin'},
    {id:'engaged',name:'Active Professional',description:'Answer 3 opportunities, including declines.',progress:Math.min(answered,3),target:3,earned:answered>=3,detail:answered+' responses'},
    {id:'quick',name:'Quick Responder',description:'Average 30 minutes or less across at least 3 timed replies.',progress:Math.min(samples,3),target:3,earned:quick,detail:samples<3?samples+' of 3 timed replies':Number.isFinite(metrics.averageMinutes)?metrics.averageMinutes+' min average · target ≤30 min':'Response timing unavailable'},
    {id:'consistent',name:'Consistent Responder',description:'Answer at least 80% of 5 or more assessed opportunities.',progress:Math.min(observed,5),target:5,earned:reliable,detail:observed?answered+' of '+observed+' assessed · target ≥80%':'No assessed opportunities yet'},
    {id:'selected',name:'First Job Selected',description:'Be selected by a customer for a job.',progress:Math.min(selected,1),target:1,earned:selected>=1,detail:selected+' customer selections'},
    {id:'completed',name:'Job Completed',description:'Record your first completed marketplace job.',progress:Math.min(completed,1),target:1,earned:completed>=1,detail:completed+' recorded completions'},
    {id:'five-jobs',name:'Completion Milestone',description:'Record 5 completed marketplace jobs.',progress:Math.min(completed,5),target:5,earned:completed>=5,detail:completed+' of 5 jobs completed'},
  ];
}
