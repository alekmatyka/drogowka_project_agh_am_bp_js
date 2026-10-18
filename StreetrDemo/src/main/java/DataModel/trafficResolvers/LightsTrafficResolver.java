package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import DataModel.LightPhase;

public interface LightsTrafficResolver extends TrafficResolver{

    public void clearPhases();
    public void addPhase(LightPhase phase);

    public boolean isGroup();

    public void setGroup(boolean group);

    public default void addDirection(int dirNumber, JunctionNode direction){
        return;
    }

    public default void addPhase(DefinedDirectionPhaseData phaseData){
        return;
    }

    public JunctionNode getNode();

}
