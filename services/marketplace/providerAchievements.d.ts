export type ProviderAchievement = {id:string;name:string;description:string;progress:number;target:number;earned:boolean;detail:string};
export function providerAchievements(metrics:{answered:number;observed:number;timeSamples:number;averageMinutes:number|null;selected:number;completed:number}|null):ProviderAchievement[]|null;
