package DataModel;

import org.locationtech.jts.algorithm.Length;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.impl.CoordinateArraySequence;

public class StreetFragment {
    private JunctionNode startNode;
    private JunctionNode endNode;
    private double length;
    private StreetProperties streetProperties;
    private int numberOfCarsToStart = 0;
    private int numberOfCarsToEnd = 0;

    public StreetFragment(JunctionNode startNode, JunctionNode endNode, StreetProperties streetProperties) {
        this.startNode = startNode;
        this.endNode = endNode;
        this.length = Length.ofLine(new CoordinateArraySequence(
                new Coordinate[]{startNode.getCoordinate(),endNode.getCoordinate()}
        ));
        this.streetProperties = streetProperties;
    }

    public StreetProperties getStreetProperties() {
        return streetProperties;
    }

    public double getLength() {
        return length;
    }

    public void addCarToFragment(JunctionNode node){
        if (node.equals(startNode)){
            numberOfCarsToStart++;
        } else if (node.equals(endNode)) {
            numberOfCarsToEnd++;
        } else {
            throw new IllegalArgumentException("TELEPORTATIONEN");
        }
    }

    public void removeCarFromFragment(JunctionNode node){
        if (node.equals(startNode)){
            numberOfCarsToStart--;
        } else if (node.equals(endNode)) {
            numberOfCarsToEnd--;
        } else {
            throw new IllegalArgumentException("TELEPORTATIONEN");
        }
    }

    public int getCarsFromFragment(JunctionNode node){
        if (node.equals(startNode)){
            return numberOfCarsToStart;
        } else if (node.equals(endNode)) {
            return numberOfCarsToEnd;
        } else {
            throw new IllegalArgumentException("TELEPORTATIONEN");
        }
    }

}
