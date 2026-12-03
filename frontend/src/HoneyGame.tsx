import ArcadeGame from './ArcadeGame';
export default function Game({onBack}: {onBack:()=>void}) { return <ArcadeGame kind="honey" onBack={onBack}/>; }
