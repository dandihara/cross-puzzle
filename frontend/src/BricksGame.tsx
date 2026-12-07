import ArcadeGame from './ArcadeGame';
export default function Game({onBack}: {onBack:()=>void}) { return <ArcadeGame kind="bricks" onBack={onBack}/>; }
