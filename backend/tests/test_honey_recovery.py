from backend import arcade_rules as r


def test_recovery_is_one_success_reward_after_drain():
    for version,reward in [(r.HONEY_VERSION,0),(r.HONEY_TUNED_VERSION,0),(r.HONEY_RECOVERY_VERSION,600)]:
        for mask in [64,96]:
            s=r.initial('honey',42,version);s.update(steps=3,direction=1,fuel=15000)
            r.step(s,mask)
            drain=60 if version==r.HONEY_VERSION else 90
            climbed=version!=r.HONEY_VERSION or mask==96
            assert s['fuel']==15000-drain+(reward if climbed else 0)
            assert s['steps']==3+int(climbed)
            r.step(s,mask);assert s['fuel']==15000-2*drain+(reward if climbed else 0)
    s=r.initial('honey',42);s['fuel']=15000;r.step(s,32)
    assert s['fuel']==15510 and s['steps']==1


def test_failure_cap_pot_boost_and_idle():
    s=r.initial('honey',42);s['fuel']=15000;r.step(s,64)
    assert s['over'] and s['fuel']==14910 and s['steps']==0
    s=r.initial('honey',42);r.step(s,32);assert s['fuel']==30000
    s=r.initial('honey',42);s.update(steps=23,fuel=1000,direction=r.course(42,23,r.HONEY_RECOVERY_VERSION))
    r.step(s,32);assert s['fuel']==30000 and s['honey']==1
    s=r.initial('honey',42);s.update(steps=75,boost=15,boost_at=1,fuel=1000)
    for _ in range(57):r.step(s,64)
    assert s['steps']==90 and s['fuel']==1000 and s['boost']==0
    for version in [r.HONEY_TUNED_VERSION,r.HONEY_RECOVERY_VERSION]:
        assert r.replay(r.initial('honey',42,version),100,[])['fuel']==21000
    s=r.initial('honey',42);s['fuel']=90;r.step(s,32)
    assert s['over'] and s['steps']==0 and s['fuel']==0
