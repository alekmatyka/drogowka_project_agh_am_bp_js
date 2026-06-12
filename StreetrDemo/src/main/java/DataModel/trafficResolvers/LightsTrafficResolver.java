package DataModel.trafficResolvers;

import DataModel.LightPhase;

public interface LightsTrafficResolver extends TrafficResolver{

    public void clearPhases();
    public void addPhase(LightPhase phase);

    public boolean isGroup();

    public void setGroup(boolean group);

}
