package DataModel;

import java.util.List;

public class LightPhase {
    private int duration;
    private int phaseNumber;
    private boolean isGreen;
    private List<JunctionNode> allowedNodes;


    public LightPhase(int duration, boolean isGreen) {
        this.duration = duration;
        this.isGreen = isGreen;
    }

    public LightPhase(int duration,int phaseNumber) {
        this.phaseNumber = phaseNumber;
        this.duration = duration;
    }

    public int getDuration() {
        return duration;
    }

    public int getPhaseNumber() {
        return phaseNumber;
    }

    public boolean isGreen() {
        return isGreen;
    }

    public List<JunctionNode> getAllowedNodes() {
        return allowedNodes;
    }
}
